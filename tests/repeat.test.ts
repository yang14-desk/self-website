import {calendarDays,calendarIndex,counts} from '../src/features/workflow/calendar'
import {expect,test} from 'vitest'
import {following, nextDate, occurrence, problem, type Rule} from '../src/features/workflow/repeat'
import {newTask} from '../src/features/workflow/model'

const rule:Rule={unit:'week',every:2,days:[3],anchor:'2026-12-31',end:null,copy:true}
test('隔周、多个星期、含结束日和漏期',()=>{
  const f={...newTask(null).fields,due_on:rule.anchor,repeat_rule:rule,note:'清单'}
  expect(following(f,'2026-12-01')).toBe('2027-01-14')
  expect(following(f,'2027-01-14')).toBe('2027-01-14')
  expect(following(f,'2027-01-15')).toBe('2027-01-28')
  expect(nextDate({...rule,days:[3,4]},'2027-01-01')).toBe('2027-01-01')
  expect(nextDate({...rule,end:'2027-01-14'},'2027-01-02')).toBe('2027-01-14')
  expect(nextDate({...rule,end:'2027-01-14'},'2027-01-15')).toBeNull()
  expect(occurrence(f,'2027-01-14')).toMatchObject({planned_on:null,due_on:'2027-01-14',note:'清单'})
  expect(occurrence({...f,planned_on:'2026-12-29',repeat_rule:{...rule,copy:false}},'2027-01-12'))
    .toMatchObject({due_on:'2027-01-14',note:null})
  expect(problem({...f,due_on:null})).toBeTruthy()
  expect(problem({...f,repeat_rule:{...rule,days:[]}})).toBeTruthy()
})
test('月底、闰年、跨世纪与日期上限',()=>{
  const month:Rule={...rule,unit:'month',every:1,anchor:'2028-01-31'}
  expect(nextDate(month,'2028-02-01')).toBe('2028-02-29')
  expect(nextDate(month,'2028-03-01')).toBe('2028-03-31')
  const year:Rule={...month,unit:'year',anchor:'2028-02-29'}
  expect(nextDate(year,'2100-01-01')).toBe('2100-02-28')
  expect(nextDate(year,'2101-03-01')).toBe('2102-02-28')
  expect(nextDate(year,'2104-01-01')).toBe('2104-02-29')
  expect(nextDate(year,'9999-12-31')).toBeNull()
})
test('周月历预计日期不增加计数，跨期截止仍可见，停止后清除',()=>{
  const task=newTask(rule.anchor)
  task.fields.repeat_rule=rule
  task.fields.due_on='2027-01-02'
  const view=(weekly:boolean)=>calendarIndex({tasks:[task],events:[]},{days:calendarDays('2027-01-16',weekly),today:rule.anchor})
  for(const week of [true,false]) {
    const index=view(week)
    expect(index.get('2027-01-14')?.[0]).toMatchObject({forecast:true,kind:'计划'})
    expect(index.get('2027-01-16')?.[0]).toMatchObject({forecast:true,kind:'截止'})
    expect(counts(index.get('2027-01-16')!)).toEqual({plans:0,due:0})
  }
  task.fields.repeat_rule=null
  expect(view(false).has('2027-01-14')).toBe(false)
})
