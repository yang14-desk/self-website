import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, test } from 'vitest'

const A = '00000000-0000-4000-8000-000000000001'
const D = '00000000-0000-4000-8000-000000000002'
const tables = ['projects', 'tasks', 'events', 'notes', 'preferences']
const migrations = readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort()
const sql = (path: string) => readFileSync('supabase/' + path, 'utf8')
async function setup(count = migrations.length) {
  const db = await PGlite.create()
  await db.exec(sql('tests/bootstrap.sql'))
  for (const file of migrations.slice(0, count)) await db.exec(sql('migrations/' + file))
  return db
}

test('从空库重放首个迁移，核对五表约束与初始拒绝', async () => {
  const db = await setup(1)
  try {
    const { rows } = await db.query<{column_name:string, data_type:string}>(`
      select column_name, data_type from information_schema.columns where table_schema='public'`)
    expect(rows.filter(r=>r.data_type === 'date')).toHaveLength(3)
    expect(rows.filter(r=>r.data_type === 'timestamp with time zone')).toHaveLength(13)
    for (const key of ['id','owner_id','version','created_at','updated_at']) {
      expect(rows.filter(r=>r.column_name === key)).toHaveLength(5)
    }
    await db.exec(`set request.jwt.claim.sub = '${A}';
      insert into projects (name) values ('样例');
      insert into tasks (title, project_id) select '任务',id from projects;
      insert into preferences(time_zone) values ('Asia/Shanghai')`)
    for (const [statement, code] of [
      ["insert into preferences(time_zone) values ('UTC')", '23505'],
      ["update preferences set time_zone='No/Such'", '23514'],
      ["update preferences set break_minutes=0", '23514'],
      ["update preferences set search_provider='invalid'", '23514'],
      ["insert into projects(name) values (' ')", '23514'],
      ["update tasks set priority='unknown'", '23514'],
      ["insert into events(title) values ('样例')", '23502'],
      [`update tasks set owner_id='${D}'`, '23503'],
    ]) await expect(db.exec(statement)).rejects.toMatchObject({code})
    expect((await db.query("select relname from pg_class where relnamespace='public'::regnamespace and relrowsecurity")).rows).toHaveLength(5)
    for (const role of ['anon','authenticated']) {
      await db.exec('set role '+role)
      for (const table of tables) {
        await expect(db.exec('select * from '+table)).rejects.toMatchObject({code:'42501'})
        await expect(db.exec('insert into '+table+' default values')).rejects.toMatchObject({code:'42501'})
      }
      await db.exec('reset role')
    }
  } finally { await db.close() }
}, 30000)

test('P5-004 复现写入角色故障，兼容迁移保留原记录和故障期间新增数据',async()=>{
  const db=await setup(3)
  try {
    await db.exec(`insert into private.site_owner(user_id) values ('${A}');
      set request.jwt.claim.sub='${A}'; set role authenticated;
      insert into notes(body) values ('原记录')`)
    const read=async()=> (await db.query('select body,version::int from notes order by body')).rows
    const update=()=>db.query("select write_owned('notes',id,1,jsonb_build_object('body','恢复写入'))->>'status' as status from notes where body='原记录'")
    await db.exec('reset role; revoke usage on schema auth from workbench_writer; set role authenticated')
    await expect(update()).rejects.toMatchObject({code:'42501'})
    await db.exec("insert into notes(body) values ('故障期间新增')")
    const before=await read()
    expect(before).toHaveLength(2)
    await db.exec('reset role')
    await db.exec(sql('migrations/20261221000400_writer_identity.sql'))
    await db.exec('set role authenticated')
    expect(await read()).toEqual(before)
    expect((await update()).rows).toEqual([{status:'updated'}])
    const after=await read()
    expect(after).toHaveLength(2)
    expect(after).toContainEqual({body:'故障期间新增',version:1})
    expect(after).toContainEqual({body:'恢复写入',version:2})
    await db.exec(`set request.jwt.claim.sub='${D}'`)
    expect(await read()).toEqual([])
    await db.exec('reset role; set role anon')
    await expect(read()).rejects.toMatchObject({code:'42501'})
  } finally {await db.close()}
},30000)

test('全量重放，分角色核对五表权限、版本与最终行', async () => {
  const db = await setup()
  await db.exec('revoke usage on schema auth from workbench_writer')
  await db.exec(sql('tests/isolated.sql'))
  async function as(user?:string) {
    await db.exec(`reset role; set request.jwt.claim.sub = '${user??''}'; set role ${user?'authenticated':'anon'}`)
  }
  async function write(target:string,id:string,expected:number,changes:object|null) {
    return (await db.query<{result:{status:string,row:Record<string,unknown>}}>(
      'select public.write_owned($1,$2,$3,$4) as result',[target,id,expected,changes && JSON.stringify(changes)]
    )).rows[0].result
  }
  const denied = (query:Promise<unknown>) => expect(query).rejects.toMatchObject({code:'42501'})
  const samples = [
    ['projects', "name", "'示例'", {name:'变更'}],
    ['tasks', "title", "'任务'", {priority:'high',planned_on:'2026-12-21'}],
    ['events', "title,due_on", "'会议','2026-12-21'", {due_on:'2026-12-22'}],
    ['notes', "body", "'PRIVATE_NOTE_CANARY'", {body:'更改'}],
    ['preferences', "time_zone", "'UTC'", {search_provider:'PubMed',time_zone:'Asia/Shanghai'}],
  ] as const
  try {
    await as(A)
    expect((await db.query('select is_site_owner() as ok')).rows).toEqual([{ok:false}])
    await denied(db.exec("insert into notes(body) values ('无权限')"))
    await denied(db.exec(`insert into private.site_owner(user_id) values ('${A}')`))
    await db.exec(`reset role; insert into private.site_owner(user_id) values ('${A}')`)
    await expect(db.exec(`insert into private.site_owner(user_id) values ('${D}')`)).rejects.toMatchObject({code:'23505'})
    const foreign=(await db.query<{id:string}>(`insert into projects(owner_id,name) values ('${D}','其他') returning id`)).rows[0].id
    await as(A)
    expect((await db.query('select is_site_owner() as ok')).rows).toEqual([{ok:true}])
    await expect(db.exec(`insert into tasks(title,project_id) values ('跨主','${foreign}')`)).rejects.toMatchObject({code:'23503'})
    for (const [table,fields,values,changes] of samples) {
      const insert = `insert into ${table}(${fields}) values (${values})`
      const {id}= (await db.query<{id:string}>(insert+' returning id')).rows[0]
      const read=()=>db.query(`select * from ${table}`)
      expect((await read()).rows).toMatchObject([{owner_id:A,version:1}])
      await denied(db.exec(`insert into ${table}(owner_id,${fields}) values ('${D}',${values})`))
      await denied(db.exec(`update ${table} set version=10`))
      await denied(db.exec(`delete from ${table}`))
      if (table==='tasks') await expect(write(table,id,1,{project_id:foreign})).rejects.toMatchObject({code:'23503'})
      for (const patch of [{version:8},{owner_id:D},{created_at:null},{}]) {
        await expect(write(table,id,1,patch)).rejects.toMatchObject({code:'22023'})
      }
      for (const user of [undefined,D]) {
        await as(user)
        if (user) {
          expect((await read()).rows).toEqual([])
          expect((await db.query('select is_site_owner() as ok')).rows).toEqual([{ok:false}])
        } else await denied(read())
        await denied(db.exec(insert))
        await denied(write(table,id,1,changes))
        await denied(write(table,id,1,null))
        await denied(db.exec('delete from private.site_owner'))
      }
      await as(A)
      const updated=await write(table,id,1,changes)
      expect(updated).toMatchObject({status:'updated',row:{...changes,owner_id:A,version:2}})
      expect(updated.row.updated_at).not.toEqual(updated.row.created_at)
      expect(await write(table,id,1,changes)).toMatchObject({status:'conflict',row:{version:2}})
      expect(await write(table,id,1,null)).toMatchObject({status:'conflict'})
      expect((await read()).rows).toMatchObject([{version:2}])
      expect(await write(table,id,2,null)).toMatchObject({status:'deleted'})
      expect(await write(table,id,2,null)).toEqual({status:'missing',row:null})
      expect((await read()).rows).toEqual([])
    }
    await db.exec('reset role')
    expect((await db.query('select id from projects')).rows).toEqual([{id:foreign}])
  } finally { await db.close() }
}, 30000)

test('P5-005 虚构站主和五表备份在新实例恢复后仍有权限隔离与版本检查', async()=>{
  const before=await setup()
  let backup:Blob
  const snapshot=async(db:PGlite)=>Promise.all(tables.map(async table=>
    (await db.query('select * from '+table+' order by id')).rows))
  let expected:Awaited<ReturnType<typeof snapshot>>
  const asOwner="set request.jwt.claim.sub='"+A+"'; set role authenticated;"
  try {
    await before.exec("insert into private.site_owner(user_id) values ('"+A+"');"+asOwner+
      "insert into projects(name) values ('课题甲');"+
      "insert into tasks(title,project_id) select '待办甲',id from projects;"+
      "insert into events(title,due_on) values ('会议甲','2026-12-31');"+
      "insert into preferences(time_zone) values ('Asia/Shanghai');"+
      "insert into notes(body) values ('便签甲');"+
      "select write_owned('notes',id,1,jsonb_build_object('body','便签乙','is_pinned',true)) from notes;")
    expected=await snapshot(before)
    expect(expected.map(r=>r.length)).toEqual([1,1,1,1,1])
    await before.exec('reset role')
    backup=await before.dumpDataDir()
    await before.exec(asOwner+"insert into notes(body) values ('备份后的新增记录')")
    expect((await snapshot(before))[3]).toHaveLength(2)
  } finally {await before.close()}
  const restored=await PGlite.create({loadDataDir:backup})
  try {
    await restored.exec(asOwner)
    expect((await restored.query('select is_site_owner() as ok')).rows).toEqual([{ok:true}])
    expect(await snapshot(restored)).toEqual(expected)
    const update=(v:number)=>restored.query("select write_owned('notes',id,"+v+",jsonb_build_object('body','恢复后')) ->> 'status' as status from notes")
    expect((await update(1)).rows).toEqual([{status:'conflict'}])
    expect((await update(2)).rows).toEqual([{status:'updated'}])
    await restored.exec("set request.jwt.claim.sub='"+D+"'")
    expect((await restored.query('select is_site_owner() as ok')).rows).toEqual([{ok:false}])
    expect(await snapshot(restored)).toEqual([[],[],[],[],[]])
    await restored.exec('reset role;set role anon')
    for(const table of tables) await expect(restored.query('select * from '+table)).rejects.toMatchObject({code:'42501'})
  } finally {await restored.close()}
},45000)

test('P19 旧页回写、新旧混用、版本与新增列权限',async()=>{
  const db=await setup(6)
  try {
    await db.exec("insert into private.site_owner(user_id) values ('"+A+"');set request.jwt.claim.sub='"+A+"';set role authenticated;insert into notes(body) values ('旧稿')")
    const read=async()=> (await db.query<Record<string,unknown>>('select * from notes')).rows[0]
    const old=await read()
    await db.exec('reset role')
    await db.exec(sql('migrations/'+migrations[6]))
    await db.exec('set role authenticated')
    expect(await read()).toEqual({...old,is_pinned:false})
    const write=async(v:number,patch:unknown)=>(await db.query<{result:string}>("select write_owned('notes',id,$1,$2)->>'status' as result from notes",[v,JSON.stringify(patch)])).rows[0].result
    expect(await write(1,{is_pinned:true})).toBe('updated')
    expect(await write(1,{body:'过期'})).toBe('conflict')
    expect(await write(2,{body:'旧页'})).toBe('updated')
    expect(await read()).toMatchObject({body:'旧页',is_pinned:true})
    expect(await write(3,{body:'带回置顶',is_pinned:true})).toBe('updated')
    for(const patch of [{},{owner_id:D},{version:1},{is_pinned:null},{is_pinned:'false'}]) {
      await expect(write(4,patch)).rejects.toMatchObject({code:'22023'})
    }
    await db.exec("insert into notes(id,body,is_pinned) select gen_random_uuid(),body,is_pinned from notes")
    expect((await db.query('select is_pinned from notes')).rows).toEqual([{is_pinned:true},{is_pinned:true}])
    await expect(db.exec('update notes set is_pinned=false')).rejects.toMatchObject({code:'42501'})
    await db.exec("set request.jwt.claim.sub='"+D+"'")
    await expect(db.exec("insert into notes(body,is_pinned) values ('X',true)")).rejects.toMatchObject({code:'42501'})
    await expect(db.exec("select write_owned('notes',gen_random_uuid(),1,jsonb_build_object('is_pinned',true))")).rejects.toMatchObject({code:'42501'})
  } finally {await db.close()}
},30000)
