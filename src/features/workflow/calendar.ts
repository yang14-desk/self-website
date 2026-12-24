import {between,following,nextDate,occurrence} from './repeat'
import type { Snapshot } from './model'

// 计划日和截止日都是自然日。UTC 仅用于日历运算，不转换账号工作时区。
export const firstDay='1000-01-01', lastDay='9999-12-31'
export const weekdays='一二三四五六日'
export const weekday=(day:string)=>(new Date(day).getUTCDay()+6)%7
export const shortDate=(day:string)=>Number(day.slice(5,7))+'月'+Number(day.slice(8))+'日'
export const monthLabel=(day:string)=>day.slice(0,4)+'年'+Number(day.slice(5,7))+'月'

function bounded(ms:number) {
  return new Date(Math.max(Date.parse(firstDay),Math.min(Date.parse(lastDay),ms))).toISOString().slice(0,10)
}
export const moveDays=(day:string,n:number)=>bounded(Date.parse(day)+n*86400000)

// month 从 1 起算，允许用 0 或 13 翻过年界。
export function jumpMonth(day:string,year:number,month:number) {
  const end=new Date(Date.UTC(year,month,0)).getUTCDate()
  return bounded(Date.UTC(year,month-1,Math.min(end,Number(day.slice(8)))))
}

export function calendarDays(page:string,weekly:boolean) {
  const anchor=weekly?page:page.slice(0,8)+'01'
  const monday=Date.parse(anchor)-weekday(anchor)*86400000
  return Array.from({length:weekly?7:42},(_,i)=>{
    const ms=monday+i*86400000
    return ms<Date.parse(firstDay)||ms>Date.parse(lastDay)?null:bounded(ms)
  })
}

export type Entry={id:string,title:string,forecast?:boolean,kind:'计划'|'截止'|'计划并截止'|'事件'}
export function calendarIndex({tasks,events}:Pick<Snapshot,'tasks'|'events'>,range?:{days:(string|null)[],today:string}) {
  const index=new Map<string,Entry[]>()
  function add(day:string,item:Entry) {
    const list=index.get(day)
    if(list) list.push(item)
    else index.set(day,[item])
  }
  for(const {id,fields:f} of tasks) {
    if(f.completed_at) continue
    const {planned_on:plan,due_on:due,title}=f
    if(plan && plan!==due) add(plan,{id:'task:'+id,title,kind:'计划'})
    if(due) add(due,{id:'task:'+id,title,kind:due===plan?'计划并截止':'截止'})
  }
  for(const {id,fields:f} of events) {
    if(!f.resolved_at) add(f.due_on,{id:'event:'+id,title:f.title,kind:'事件'})
  }
  if(range) {
    const days=range.days.filter((day):day is string=>!!day)
    const first=days[0],last=days.at(-1)
    if(!first||!last) return index
    for(const {id,fields:f} of tasks) {
      if(f.completed_at||!f.repeat_rule) continue
      const start=following(f,range.today)
      if(!start||start>last) continue
      const t=f.carry??f
      const offset=t.planned_on&&t.due_on?between(t.planned_on,t.due_on):0
      // 两个区间分别投影，长截止间隔也只扫描可见天数。
      for(const day of days) {
        if(day<range.today) continue
        for(const anchor of offset?[day,moveDays(day,-offset)]:[day]) {
          if(anchor<start||nextDate(f.repeat_rule,anchor)!==anchor) continue
          const item=occurrence(f,anchor)
          if(item.planned_on!==day&&item.due_on!==day) continue
          const kind=item.planned_on===day?(item.due_on===day?'计划并截止':'计划'):'截止'
          add(day,{id:'forecast:'+id+':'+anchor,title:item.title,kind,forecast:true})
        }
      }
    }
  }
  return index
}
export function counts(list:Entry[]) {
  list=list.filter(entry=>!entry.forecast)
  const plans=list.filter(entry=>entry.kind==='计划').length
  return {plans,due:list.length-plans}
}
