import {describe,expect,it} from 'vitest'
import {calendarDays,calendarIndex,counts,firstDay,jumpMonth,lastDay,moveDays} from '../src/features/workflow/calendar'
import {workDay,newTask,fresh} from '../src/features/workflow/model'

describe('首页工作日历',()=>{
  it('周一开头，跨年保持七天，月历固定六行',()=>{
    expect(calendarDays('2027-01-01',true)).toEqual(['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03'])
    const may=calendarDays('2021-05-31',false)
    expect(may).toHaveLength(42)
    expect([may[0],may[35],may[41]]).toEqual(['2021-04-26','2021-05-31','2021-06-06'])
  })
  it('月底、跨年与闰年',()=>{
    expect(jumpMonth('2028-01-31',2028,2)).toBe('2028-02-29')
    expect(jumpMonth('2028-02-29',2100,2)).toBe('2100-02-28')
    expect(jumpMonth('2026-12-31',2026,13)).toBe('2027-01-31')
    expect(jumpMonth('2027-01-31',2027,0)).toBe('2026-12-31')
  })
  it('四位年份边界不生成错误日期',()=>{
    expect(moveDays(firstDay,-1)).toBe(firstDay)
    expect(moveDays(lastDay,7)).toBe(lastDay)
    expect(calendarDays(lastDay,false).at(-1)).toBeNull()
    expect(calendarDays(firstDay,false)).toContain(firstDay)
  })
  it('按账号时区定位，自然日翻页不受夏令时干扰',()=>{
    const instant='2026-12-31T16:00:00Z'
    expect(workDay('Asia/Shanghai',instant)).toBe('2027-01-01')
    expect(workDay('America/New_York',instant)).toBe('2026-12-31')
    expect(moveDays('2026-03-08',1)).toBe('2026-03-09')
  })
  it('计划与截止分日展示，同日合并，独立事件按来源区分',()=>{
    const a=newTask('2026-12-23'),b=newTask('2026-12-24')
    a.fields.due_on=b.fields.due_on='2026-12-24'
    const event=fresh('events',{title:'组会',due_on:'2026-12-24',resolved_at:null})
    event.id=a.id
    const index=calendarIndex({tasks:[a,b,newTask(null)],events:[event]})
    expect(index.size).toBe(2)
    expect(index.get('2026-12-23')![0].kind).toBe('计划')
    const items=index.get('2026-12-24')!
    expect(items.map(i=>i.kind)).toEqual(['截止','计划并截止','事件'])
    expect(counts(items)).toEqual({plans:0,due:3})
    expect(new Set(items.map(i=>i.id)).size).toBe(3)
  })
  it('保留完整列表与原逾期日，完成、处理和恢复后重建',()=>{
    const tasks=Array.from({length:6},()=>newTask('2026-12-25'))
    tasks[5].fields.due_on='2026-12-22'
    const event=fresh('events',{title:'组会',due_on:'2026-12-23',resolved_at:null})
    const read=()=>calendarIndex({tasks,events:[event]})
    expect(read().get('2026-12-25')).toHaveLength(6)
    tasks[5].fields.completed_at=event.fields.resolved_at='2026-12-24T02:00:00Z'
    expect([...read().keys()]).toEqual(['2026-12-25'])
    tasks[5].fields.completed_at=event.fields.resolved_at=null
    expect(read().get('2026-12-22')).toHaveLength(1)
    expect(read().get('2026-12-23')).toHaveLength(1)
    expect(read().has('2026-12-24')).toBe(false)
  })
})
