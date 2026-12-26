import {readFileSync,readdirSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {test,expect} from 'vitest'
import {nextDate,type Rule} from '../src/features/workflow/repeat'
import type {Task} from '../src/features/workflow/model'

const owner='00000000-0000-4000-8000-000000000001'
const asOwner="set request.jwt.claim.sub='"+owner+"';set role authenticated;"
const files=readdirSync('supabase/migrations').filter(s=>s.endsWith('.sql')).sort()
const sql=(name:string)=>readFileSync('supabase/migrations/'+name,'utf8')
const rule:Rule={unit:'week',anchor:'2099-01-01',every:2,days:[3],end:null,copy:true}
const payload={title:'例会',priority:'medium',note:'两行\n清单',planned_on:rule.anchor,due_on:'2099-01-03',repeat_rule:rule}
type Record=Task['fields']&{id:string,version:number}
type Response={row:Record,added:Record,removed:string,status:string}
test('升级旧库、受限角色、并发推进、重放、恢复、临时改期、回滚和停止',async()=>{
  const db=await PGlite.create()
  try {
    await db.exec(readFileSync('supabase/tests/bootstrap.sql','utf8'))
    for(const f of files.slice(0,4)) await db.exec(sql(f))
    await db.exec("insert into private.site_owner(user_id) values ('"+owner+"');"+asOwner+
      "insert into tasks(title) values ('旧任务');reset role;revoke usage on schema auth from workbench_writer")
    const backup=await db.dumpDataDir()
    for(const f of files.slice(4)) await db.exec(sql(f))
    for(const unit of ['day','week','month','year'] as const) {
      const r={...rule,unit,every:unit==='week'?2:1,days:[1,3],anchor:unit==='week'?rule.anchor:'2028-02-29'}
      for(const day of ['2028-03-01','2099-01-02','2100-02-01','2104-02-01']) {
        const x=await db.query('select private.next_task_day($1,$2)::text as d',[JSON.stringify(r),day])
        expect(x.rows).toEqual([{d:nextDate(r,day)}])
      }
    }
    await db.exec(asOwner)
    expect((await db.query('select title,note,series_id from tasks')).rows).toEqual([{title:'旧任务',note:null,series_id:null}])
    // v1.2.0 会将读取到的全部业务列原样发回，新加入的系列列均为空。
    const oldWrite=()=>db.query("select write_owned('tasks',id,version,(to_jsonb(t)-array['id','owner_id','created_at','updated_at','version'])||jsonb_build_object('title','旧页编辑'))->>'status' s from tasks t")
    expect((await oldWrite()).rows).toEqual([{s:'updated'}])
    await expect(db.exec("select write_owned('tasks',id,version,jsonb_build_object('series_id',gen_random_uuid())) from tasks")).rejects.toThrow('invalid_fields')
    const action=async(id:string,v:number,name:string,changes:unknown=null,token=crypto.randomUUID())=>
      (await db.query<{r:Response}>('select task_action($1,$2,$3,$4,$5) r',[id,v,name,JSON.stringify(changes),token])).rows[0].r
    const id=crypto.randomUUID()
    await expect(action(id,0,'save',{...payload,repeat_rule:{...rule,every:0}})).rejects.toThrow()
    const first=await action(id,0,'save',payload)
    expect(first.row.note).toBe(payload.note)
    expect(first.row.series_id).toBeTruthy()
    expect((await db.query("select write_owned('tasks',id,version,null)->>'status' s from tasks where series_id is not null")).rows)
      .toEqual([{s:'conflict'}])
    const token=crypto.randomUUID()
    const [done,race]=await Promise.all([action(id,1,'complete',null,token),action(id,1,'complete')])
    expect(race.status).toBe('conflict')
    expect(await action(id,1,'complete',null,token)).toEqual(done)
    expect(done.added).toMatchObject({planned_on:'2099-01-15',due_on:'2099-01-17',note:payload.note,previous_id:id})
    expect((await action(id,2,'restore')).removed).toBe(done.added.id)
    await action(id,3,'one',{...payload,title:'临时',planned_on:'2099-01-02',note:'仅本次'})
    const after=await action(id,4,'complete')
    expect(after.added).toMatchObject({title:'例会',planned_on:'2099-01-15',due_on:'2099-01-17',note:payload.note})
    await action(after.added.id,1,'save',{...payload,repeat_rule:{...rule,copy:false},planned_on:'2099-01-15',due_on:null})
    expect((await action(id,5,'restore')).status).toBe('conflict')
    expect((await action(id,5,'detach')).row.series_id).toBeNull()
    // 独立恢复后可用同一个任务开始新系列，旧系列的后继仍然保留。
    await action(id,6,'save',{...payload,planned_on:null,due_on:rule.anchor})
    const separate=await action(id,7,'complete')
    expect(separate.added).toMatchObject({planned_on:null,due_on:'2099-01-15'})
    expect(separate.added.series_id).not.toBe(after.added.series_id)
    await action(separate.added.id,1,'delete')
    const skipped=await action(after.added.id,2,'skip')
    expect(skipped.added).toMatchObject({planned_on:'2099-01-29',note:null})
    await db.exec("reset role;create function private.abort_child() returns trigger language plpgsql as $$begin raise exception 'forced';end;$$;"+
      "create trigger abort_child before insert on tasks for each row execute function private.abort_child();set role authenticated")
    await expect(action(skipped.added.id,1,'complete')).rejects.toThrow('forced')
    await db.exec("reset role;drop trigger abort_child on tasks;set role authenticated")
    expect((await action(skipped.added.id,1,'stop',{title:'普通'})).row.series_id).toBeNull()
    await db.exec("set request.jwt.claim.sub='00000000-0000-4000-8000-000000000002'")
    await expect(action(id,1,'complete')).rejects.toMatchObject({code:'42501'})
    await db.exec('reset role;set role anon')
    await expect(action(id,0,'save',payload)).rejects.toMatchObject({code:'42501'})
    const restored=await PGlite.create({loadDataDir:backup})
    try {
      await restored.exec(asOwner)
      expect((await restored.query('select title from tasks')).rows).toEqual([{title:'旧任务'}])
    } finally {await restored.close()}
  } finally {await db.close()}
},40000)
