import {expect,test} from 'vitest'
import {board,defaults,duplicate,initialTask,type View,type Filters} from '../src/features/workflow/board'
import {empty,fresh,newTask,type Task} from '../src/features/workflow/model'

const d='2026-12-30'
function task(id:string,planned:string|null=null,due:string|null=null,extra:Partial<Task['fields']>={}) {
  const t=newTask(planned)
  return {...t,id,fields:{...t.fields,title:id,due_on:due,...extra}}
}
function grouped(tasks:Task[],view:View='#/tasks',today=d,options:Partial<Filters>={}){
  return board({...empty,tasks},view,today,'Asia/Shanghai',{...defaults,...options}).groups
    .map(g=>[g.key,g.rows.map(t=>t.id).join(',')])
}

test('双日期只归首组，计划已过不误报截止逾期，跨年跨周周日的明天不重复',()=>{
  const rows=[task('a',d,'2027-01-01'),task('b',d,'2026-12-29'),task('c','2026-12-29',d),
    task('d',null,'2026-12-31'),task('e','2027-01-20','2027-01-03'),task('f','2027-01-04'),
    task('g',null,'2027-01-11'),task('h'),task('i','2026-12-28')]
  expect(grouped(rows)).toEqual([['已逾期','b'],['今天截止','c'],['今日计划','a']])
  expect(grouped(rows,'#/tasks/future')).toEqual([['明天','d'],['本周剩余','e'],['下周','f'],['更晚','g']])
  expect(grouped(rows,'#/tasks/all')).toEqual([['截止逾期','b'],['计划已过','c,i'],['有日期','d,a,e,g,f'],['待安排','h']])
  expect(grouped(rows,'#/tasks/future','2027-01-03')).toEqual([['明天','f'],['更晚','g']])
  expect(grouped(rows.slice(0,1),'#/tasks/future','2026-12-31')).toEqual([['明天','a']])
})
test('按工作日完成和恢复，进度独立于筛选，历史闭区间',()=>{
  const a=task('a',d),b=task('b',null,null,{completed_at:'2026-12-29T15:59Z'})
  const data={...empty,tasks:[a,b]}
  expect(board(empty,'#/tasks',d,'UTC').progress).toBe('今天还没有安排')
  a.fields.completed_at='2026-12-29T16:00Z'
  expect(board(data,'#/tasks',d,'Asia/Shanghai',{...defaults,query:'x'})).toMatchObject({groups:[],count:1,total:1,empty:false})
  expect(grouped(data.tasks)).toEqual([['今日已完成','a']])
  expect(grouped(data.tasks,'#/tasks/done',d,{period:'custom',start:d,end:d})).toEqual([[d,'a']])
  expect(grouped(data.tasks,'#/tasks/done')).toEqual([[d,'a'],['2026-12-29','b']])
  a.fields.completed_at=null
  expect(grouped(data.tasks)).toEqual([['今日计划','a']])
})
test('同组按优先级、截止、计划、稳定编号排序，创建时间独立于更新，不改快照',()=>{
  const rows=[task('z',d),task('a',d),task('b',d,'2027-01-01'),task('c',d,null,{priority:'high'})]
  rows[0].created_at='2026-12-29T08:00Z'
  rows[1].created_at='2026-12-28T08:00Z'
  rows[1].updated_at='2026-12-30T08:00Z'
  expect(grouped(rows)).toEqual([['今日计划','c,b,a,z']])
  expect(grouped(rows,'#/tasks',d,{sort:'due'})).toEqual([['今日计划','b,c,a,z']])
  expect(grouped(rows,'#/tasks',d,{sort:'created'})).toEqual([['今日计划','z,a,c,b']])
  expect(rows.map(r=>r.id)).toEqual(['z','a','b','c'])
})
test('课题、备注、无课题、类型、优先级和日期筛选取交集；复制脱离系列、归档与历史',()=>{
  const p=fresh('projects',{name:'Project 乙',archived_at:d})
  const a=task('a',d,'2027-01-03',{note:'ABC',project_id:p.id,priority:'high',
    series_id:'s',repeat_rule:{unit:'day',anchor:d,days:[],every:1,end:null,copy:true}})
  const b=task('b',d)
  const data={...empty,projects:[p],tasks:[a,b]}
  const filtered=(filters:Partial<Filters>)=>board(data,'#/tasks',d,'UTC',{...defaults,...filters}).groups.flatMap(g=>g.rows)
  expect(filtered({query:'  abC ',priority:'high',project:p.id,kind:'repeat',field:'due_on',period:'week'})).toEqual([a])
  expect(filtered({query:'project',project:p.id})).toEqual([a])
  expect(filtered({query:'abc',field:'due_on',period:'month'})).toEqual([])
  expect(filtered({project:'none',kind:'plain',period:'today'})).toEqual([b])
  expect(initialTask('#/tasks/future',d,p.id,data).fields).toMatchObject({planned_on:'2026-12-31',project_id:null})
  a.fields.completed_at=d
  const copy=duplicate(a,data)
  expect(copy.fields).toEqual({...newTask(null).fields,title:'a',priority:'high',note:'ABC'})
  expect(copy.id).not.toBe(a.id)
})
