import {expect,test} from 'vitest'
import {empty,fresh,newTask} from '../src/features/workflow/model'
import {projectSummaries} from '../src/features/workflow/projectStats'

test('P12 仅按真实主任务计进度，今日含逾期并去重，归档保留实例',()=>{
  const today='2026-12-31',project=fresh('projects',{name:'甲',archived_at:null})
  const archived=fresh('projects',{name:'乙',archived_at:today})
  const a=newTask(today,project.id),b=newTask(today,project.id),c=newTask(null,project.id)
  a.fields.due_on='2026-12-28'
  a.fields.steps=[{id:'甲',title:'一',completed_at:today}]
  a.fields.series_id=b.fields.series_id='组'
  b.fields.completed_at='2026-12-30T18:00:00Z'
  b.fields.due_on='2026-12-20'
  c.fields.due_on='2027-01-01'
  const data={...empty,projects:[archived,project],tasks:[a,b,c,newTask(today)]}
  const [first,second]=projectSummaries(data,today,'Asia/Shanghai')
  expect(first).toMatchObject({percent:33,total:3,today:1,late:1,nearest:'2026-12-28',done:[b],active:[a,c]})
  expect(second).toMatchObject({total:0,percent:null})
  project.fields.archived_at=today
  expect(projectSummaries(data,today,'Asia/Shanghai')[1].total).toBe(3)
})
