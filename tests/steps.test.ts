import {readFileSync,readdirSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {test,expect} from 'vitest'

const owner='00000000-0000-4000-8000-000000000001'
const other='00000000-0000-4000-8000-000000000002'
const asOwner="set request.jwt.claim.sub='"+owner+"'; set role authenticated;"
const step=(title:string)=>({id:crypto.randomUUID(),title,completed_at:null as string|null})
type Step=ReturnType<typeof step>
type Item={id:string,version:number,steps:Step[],completed_at:string|null,project_id:string|null}
type Response={row:Item,added:Item,status:string}
test('P12 删除课题只解关联，保留步骤、完成历史和其他课题的重复安排',async()=>{
  const db=await PGlite.create()
  const files=readdirSync('supabase/migrations').filter(x=>x.endsWith('.sql')).sort()
  const load=(file:string)=>db.exec(readFileSync('supabase/migrations/'+file,'utf8'))
  const migration=files.findIndex(f=>f.endsWith('_project_delete.sql'))
  const [a,b,x,y]=Array.from({length:4},()=>crypto.randomUUID())
  const action=async(id:string,v:number,op:string,changes:unknown={})=>
    (await db.query<{r:Response}>('select task_action($1,$2,$3,$4,gen_random_uuid()) r',[id,v,op,JSON.stringify(changes)])).rows[0].r
  const remove=async(v:number)=>(await db.query<{s:string}>("select write_owned('projects',$1,$2,null)->>'status' s",[a,v])).rows[0].s
  const snapshot=async()=>Promise.all(['projects','tasks_with_steps','notes'].map(async table=>
    (await db.query<Record<string,unknown>>('select * from '+table+' order by id')).rows))
  try {
    await db.exec(readFileSync('supabase/tests/bootstrap.sql','utf8'))
    for(const f of files.slice(0,migration)) await load(f)
    await db.exec("insert into private.site_owner(user_id) values ('"+owner+"');"+asOwner)
    await db.query("insert into projects(id,name) values ($1,'甲'),($2,'乙')",[a,b])
    await db.query("insert into notes(body,project_id) values ('甲稿',$1),('乙稿',$2)",[a,b])
    await db.query("insert into tasks(title,completed_at,project_id) values ('已完成',now(),$1)",[a])
    const repeat_rule={unit:'day',anchor:'2099-01-01',every:1,days:[],end:null,copy:false}
    for(const [id,original,current] of [[x,a,b],[y,b,a]]) {
      await action(id,0,'save',{title:'重复',priority:'medium',project_id:original,planned_on:repeat_rule.anchor,repeat_rule,steps:[step('保留步骤')]})
      await action(id,1,'one',{project_id:current})
    }
    await db.query("select write_owned('projects',$1,1,jsonb_build_object('archived_at',now()))",[a])
    const before=await snapshot()
    await db.exec('reset role')
    await load(files[migration])
    await db.exec(asOwner)
    expect(await snapshot()).toEqual(before)
    expect(await remove(1)).toBe('conflict')
    await db.exec("set request.jwt.claim.sub='"+other+"'")
    await expect(remove(2)).rejects.toMatchObject({code:'42501'})
    await db.exec(asOwner)
    await db.exec('begin')
    expect(await remove(2)).toBe('deleted')
    await db.exec('rollback')
    expect(await snapshot()).toEqual(before)
    expect(await remove(2)).toBe('deleted')
    expect(await remove(2)).toBe('missing')
    const [projects,tasks,notes]=await snapshot()
    expect(projects).toMatchObject([{id:b,version:1}])
    expect(notes).toEqual(expect.arrayContaining([expect.objectContaining({body:'甲稿',project_id:null,version:2}),
      expect.objectContaining({body:'乙稿',project_id:b,version:1})]))
    expect(tasks.find(t=>t.title==='已完成')).toMatchObject({completed_at:expect.anything(),project_id:null,version:2})
    for(const [id,current,next] of [[x,b,null],[y,null,b]] as const){
      expect(tasks.find(t=>t.id===id)).toMatchObject({project_id:current,carry:{project_id:next},version:3,steps:[{title:'保留步骤'}]})
      expect((await action(id,2,'complete')).status).toBe('conflict')
      expect((await action(id,3,'complete')).added).toMatchObject({project_id:next,steps:[{title:'保留步骤'}]})
    }
  } finally {await db.close()}
},45000)

test('P12 增量迁移、双端版本、权限、原子推进、模板与备份恢复',async()=>{
  const db=await PGlite.create()
  const files=readdirSync('supabase/migrations').filter(x=>x.endsWith('.sql')).sort()
  const migrate=(idx:number)=>db.exec(readFileSync('supabase/migrations/'+files[idx],'utf8'))
  const action=async(id:string,v:number,op:string,changes:unknown={},token=crypto.randomUUID())=>
    (await db.query<{r:Response}>('select task_action($1,$2,$3,$4,$5) r',[id,v,op,JSON.stringify(changes),token])).rows[0].r
  const id=crypto.randomUUID(),plain=crypto.randomUUID()
  const read=async(key:string)=>(await db.query<Item>('select * from tasks_with_steps where id=$1',[key])).rows[0]
  try {
    await db.exec(readFileSync('supabase/tests/bootstrap.sql','utf8'))
    for(let i=0;i<5;i++) await migrate(i)
    await db.exec("insert into private.site_owner(user_id) values ('"+owner+"');"+asOwner+
      "insert into projects(name) values ('甲');insert into tasks(title) values ('旧记录');reset role; revoke usage on schema auth from workbench_writer")
    const before=await db.dumpDataDir()
    await migrate(5)
    await db.exec(asOwner)
    const project=(await db.query<{id:string}>('select * from projects')).rows[0]
    expect(project).toMatchObject({description:null,color:'blue'})
    expect((await db.query('select steps from tasks_with_steps')).rows).toEqual([{steps:[]}])
    const steps=[step('甲'),step('乙')]
    const fields={title:'任务',priority:'medium',steps,completed_at:null}
    const rule={unit:'day',anchor:'2099-01-01',every:1,days:[],end:null,copy:false}
    const series={...fields,completed_at:undefined,repeat_rule:rule,planned_on:rule.anchor,project_id:project.id}
    await action(id,0,'save',series)
    await expect(action(plain,0,'plain',fields)).rejects.toThrow()
    expect(await read(plain)).toBeUndefined()
    const single={...fields,steps:[step('独立')]}
    await action(plain,0,'plain',single)
    await db.exec("select write_owned('tasks',id,1,jsonb_build_object('title','旧页修改')) from tasks where id='"+plain+"'")
    expect((await read(plain)).steps).toEqual(single.steps)
    await expect(action(plain,2,'plain',{...single,steps:[step('  ')]})).rejects.toThrow()
    await expect(action(plain,2,'plain',{...single,steps:[{...step('错'),task_id:id}]})).rejects.toThrow()
    expect((await read(plain)).version).toBe(2)
    await action(plain,2,'plain',{...single,steps:[]})
    expect((await read(plain)).steps).toEqual([])
    const edited=[{...steps[1],title:'临时',completed_at:new Date().toISOString()},steps[0]]
    const [a,b]=await Promise.all([action(id,1,'one',{...series,steps:edited}),action(id,1,'one',series)])
    expect(a.row.steps.map(x=>x.title)).toEqual(['临时','甲'])
    expect(b.status).toBe('conflict')
    expect(b.row.steps).toEqual(a.row.steps)
    const token=crypto.randomUUID()
    const done=await action(id,2,'complete',{},token)
    expect(await action(id,2,'complete',{},token)).toEqual(done)
    expect(done.added.steps.map(x=>[x.title,x.completed_at])).toEqual([['甲',null],['乙',null]])
    expect(done.row.steps).toEqual(a.row.steps)
    await action(id,3,'restore')
    expect(await read(done.added.id)).toBeUndefined()
    await db.exec("select write_owned('projects',id,1,jsonb_build_object('archived_at',now(),'description','保留','color','teal')) from projects")
    await expect(db.exec("insert into tasks(title,project_id) select '新增',id from projects")).rejects.toThrow('inactive_project')
    const finished=await action(id,4,'one',{...series,steps:edited,finish:true})
    const child=finished.added
    expect(child.project_id).toBeNull()
    expect(finished.row.project_id).toBe(project.id)
    expect(finished.row.completed_at).toBeTruthy()
    await action(child.id,1,'save',{steps:[child.steps[1]]})
    expect((await action(id,finished.row.version,'restore')).status).toBe('conflict')
    await action(id,finished.row.version,'detach')
    const next=await action(child.id,2,'skip')
    expect(next.added.steps.map(x=>x.title)).toEqual(['乙'])
    await action(next.added.id,1,'delete')
    expect((await db.query('select task_id from task_steps')).rows).toEqual([{task_id:id},{task_id:id}])
    await expect(db.exec("delete from task_steps")).rejects.toMatchObject({code:'42501'})
    await db.exec('reset role')
    await expect(db.exec("insert into task_steps(owner_id,task_id,title,position) values ('"+other+"','"+id+"','越界',3)")).rejects.toMatchObject({code:'23503'})
    const after=await db.dumpDataDir()
    await db.exec("set request.jwt.claim.sub='"+other+"'; set role authenticated")
    expect((await db.query('select * from task_steps')).rows).toEqual([])
    expect(await read(id)).toBeUndefined()
    await expect(action(id,1,'plain',fields)).rejects.toMatchObject({code:'42501'})
    await db.exec('reset role;set role anon')
    for(const table of ['tasks_with_steps','task_steps'])
      await expect(db.query('select * from '+table)).rejects.toMatchObject({code:'42501'})
    for(const backup of [before,after]){
      const restored=await PGlite.create({loadDataDir:backup})
      try {
        await restored.exec(asOwner)
        if(backup===before) expect((await restored.query('select title from tasks')).rows).toEqual([{title:'旧记录'}])
        else {
          expect((await restored.query('select title from task_steps order by position')).rows).toEqual([{title:'临时'},{title:'甲'}])
          expect((await restored.query('select description,color from projects')).rows).toEqual([{description:'保留',color:'teal'}])
        }
      } finally {await restored.close()}
    }
  } finally {await db.close()}
},60000)
