import {readFileSync,readdirSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {test,expect} from 'vitest'
import {filterNotes,indexNotes,normalizeTags,noteTask} from '../src/features/workflow/noteModel'

test('P19 C 保留源稿的换行和超长内容，按三项交集筛选',()=>{
  const long='   备注\r\n'+'字'.repeat(4001)
  const task=noteTask('\r\n  标题  \r\n'+long,'2026-12-28','a')
  expect(task.fields).toMatchObject({title:'标题',note:long,planned_on:'2026-12-28',project_id:'a'})
  const tags=normalizeTags(['  讨论 ','','　讨论','课程 安排'])
  expect(tags).toEqual(['讨论','课程 安排'])
  const items=indexNotes(['a',null].map((project_id,i)=>({id:String(i),version:1,updated_at:'2026-12-28',
    table:'notes',fields:{project_id,tags,body:'组会\n摘要'}})),'2026-12-28','Asia/Shanghai')
  expect(filterNotes(items,'摘要','none','讨论').map(t=>t.row.id)).toEqual(['1'])
  expect(filterNotes(items,'摘要','a','讨论').map(t=>t.row.id)).toEqual(['0'])
  expect(filterNotes(items,'不存在','a','讨论')).toEqual([])
})

test('P19 C 旧页、归档与归属边界、版本和隔离恢复',async()=>{
  const db=await PGlite.create()
  const owner='00000000-0000-4000-8000-000000000001'
  const other='00000000-0000-4000-8000-000000000002'
  const login="set request.jwt.claim.sub='"+owner+"';set role authenticated;"
  const sql=(f:string)=>readFileSync('supabase/'+f,'utf8')
  const notes=async(d:PGlite)=>(await d.query<Record<string,unknown>>('select * from notes order by id')).rows
  let backup:Blob,expected:Record<string,unknown>[]
  try {
    await db.exec(sql('tests/bootstrap.sql'))
    const files=readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()
    for(const f of files.slice(0,7)) await db.exec(sql('migrations/'+f))
    await db.exec("insert into private.site_owner(user_id) values ('"+owner+"');"+
      "insert into projects(id,owner_id,name) values ('"+other+"','"+other+"','他人');"+login+
      "insert into projects(name) values ('记录'); insert into notes(body,is_pinned) values ('旧稿',true)")
    const [old]=await notes(db)
    await db.exec('reset role')
    for(const f of files.slice(7)) await db.exec(sql('migrations/'+f))
    await db.exec(login)
    expect(await notes(db)).toEqual([{...old,project_id:null,tags:[]}])
    const project=(await db.query<{id:string}>('select id from projects')).rows[0].id
    const write=async(v:number,patch:unknown)=>(await db.query<{s:string}>(
      "select write_owned('notes',id,$1,$2)->>'status' s from notes",[v,JSON.stringify(patch)])).rows[0].s
    for(const tags of [null,{},[null],[1],['a',[]]]) await expect(write(1,{tags})).rejects.toMatchObject({code:'22023'})
    await expect(write(1,{project_id:other})).rejects.toMatchObject({code:'23503'})
    await expect(db.exec("update notes set tags='{}'")).rejects.toMatchObject({code:'42501'})
    expect(await write(1,{project_id:project,tags:[' 甲 ','','甲','　乙　']})).toBe('updated')
    expect(await write(1,{tags:[]})).toBe('conflict')
    expect(await write(2,{body:'旧端正文'})).toBe('updated')
    await db.exec("select write_owned('projects',id,1,jsonb_build_object('archived_at',now())) from projects")
    expect(await write(3,{body:'历史',project_id:project,is_pinned:true,tags:['甲','乙']})).toBe('updated')
    expect((await notes(db))[0]).toMatchObject({body:'历史',project_id:project,is_pinned:true,tags:['甲','乙']})
    await expect(db.exec("insert into notes(body,project_id) select '新',id from projects")).rejects.toMatchObject({code:'23503'})
    expected=await notes(db)
    await db.exec('reset role')
    backup=await db.dumpDataDir()
    await db.exec(login)
    expect(await write(4,{project_id:null})).toBe('updated')
    await expect(write(5,{project_id:project})).rejects.toMatchObject({code:'23503'})
    await db.exec("set request.jwt.claim.sub='"+other+"'")
    expect(await notes(db)).toEqual([])
    await expect(db.exec("insert into notes(body,tags) values ('X','{a}')")).rejects.toMatchObject({code:'42501'})
  } finally {await db.close()}
  const restored=await PGlite.create({loadDataDir:backup})
  try {
    await restored.exec(login)
    expect(await notes(restored)).toEqual(expected)
    await restored.exec("select write_owned('notes',id,4,jsonb_build_object('tags',array['恢复'])) from notes")
    expect((await notes(restored))[0]).toMatchObject({body:'历史',tags:['恢复'],project_id:expected[0].project_id})
  } finally {await restored.close()}
},45000)
