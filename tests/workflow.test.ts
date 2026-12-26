import { test,expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { collect,repository } from '../src/features/workflow/repository'
import { countdown,deadlines,empty,fresh,newTask,taskLists,workDay } from '../src/features/workflow/model'

test('双客户端新增、完成、恢复，首次新增回包丢失后按原 ID 核实',async ()=>{
  let row:Record<string,unknown>|undefined
  let posts=0
  const client=()=>repository(createClient('https://example.invalid','test',{
    auth:{persistSession:false,autoRefreshToken:false},
    global:{fetch:async (input,init)=>{
      const url=new URL(String(input))
      const fields=JSON.parse(String(init?.body??'{}'))
      if (url.pathname.endsWith('/write_owned')) {
        expect(fields.expected).toBe(row?.version)
        expect(fields.row_id).toBe(row?.id)
        row={...row,...fields.changes,version:fields.expected+1}
        return Response.json({status:'updated',row})
      }
      if (init?.method==='POST') {
        posts++
        row={...fields,version:1,updated_at:new Date().toISOString()}
        return Response.json({message:'响应丢失'},{status:400})
      }
      const rows=(url.pathname.endsWith('/tasks')||url.pathname.endsWith('/tasks_with_steps')) && row?[row]:[]
      return Response.json(rows,{headers:{'content-range':'0-0/'+rows.length}})
    }},
  }),()=>{throw Error('意外失效')})
  const a=client(),b=client(),signal=new AbortController().signal
  const task=newTask('2026-12-21')
  task.fields.title='双端样例'
  await expect(a.write(task,false,signal)).rejects.toThrow()
  expect(await a.write(task,false,signal)).toMatchObject({status:'saved'})
  expect(posts).toBe(1)
  const remote=(await b.load(signal)).tasks[0]
  expect(remote.fields).toEqual(task.fields)
  remote.fields.completed_at=new Date().toISOString()
  await b.write(remote,false,signal)
  const done=(await a.load(signal)).tasks[0]
  expect(done.fields.completed_at).toBeTruthy()
  done.fields.completed_at=null
  await a.write(done,false,signal)
  expect((await b.load(signal)).tasks).toMatchObject([{version:3,fields:{completed_at:null}}])
})

test('短页继续读取，拒绝中途失败、重复页及总数变化',async ()=>{
  const rows=[{id:'a'},{id:'b'}]
  expect(await collect(async after=>({data:[rows[after?1:0]],count:after?1:2}))).toEqual(rows)
  for (const last of [{data:[],count:1},{data:[rows[0]],count:1},{data:[],count:0},{data:[],count:null}]) {
    await expect(collect(async after=>after?last:{data:[rows[0]],count:2})).rejects.toThrow()
  }
})

test('跨月、工作时区与夏令时均按自然日计数',()=>{
  const instant='2026-01-31T16:00:00Z'
  expect(workDay('Asia/Shanghai',instant)).toBe('2026-02-01')
  expect(workDay('UTC',instant)).toBe('2026-01-31')
  expect(workDay('Asia/Shanghai','2026-01-31T15:59:59Z')).toBe('2026-01-31')
  expect(countdown('2026-03-09','2026-03-08')).toBe('剩 1 天')
  expect(countdown('2026-01-30','2026-02-01')).toBe('逾期 2 天')
  expect(countdown('2026-02-01','2026-02-01')).toBe('今天截止')
})

test('今日去重、未来排除今日、保留过去计划与无日期，完成倒序与恢复倒计时',()=>{
  const day='2026-02-01',next='2026-02-02',past='2026-01-31'
  const [a,b,c,d,e,f,g]=[day,next,next,past,null,day,past].map(d=>newTask(d))
  a.fields.due_on=day
  b.fields.due_on=past
  f.fields.completed_at='2026-01-31T16:00:00Z'
  g.fields.completed_at='2026-01-31T15:59:59Z'
  const tasks=[a,b,c,d,e,g,f]
  const lists=()=>taskLists(tasks,day,'Asia/Shanghai')
  expect(lists()).toEqual({current:[a,b],future:[c],active:[a,b,c,d,e],done:[f,g],count:1,total:3,progress:'已完成 1 / 3'})
  expect(taskLists(tasks,day,'UTC').progress).toBe('已完成 0 / 2')
  expect(taskLists([],day,'UTC').progress).toBe('今天还没有安排')
  const event=fresh('events',{title:'示例',due_on:next,resolved_at:null})
  const due=()=>deadlines({...empty,tasks,events:[event]})
  expect(due()).toEqual([b,a,event])
  b.fields.completed_at='2026-02-01T10:00:00Z'
  event.fields.resolved_at=b.fields.completed_at
  expect(due()).toEqual([a])
  b.fields.completed_at=null
  expect(due()).toEqual([b,a])
})
