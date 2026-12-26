import type { Task } from './model'
import { firstDay, lastDay, moveDays, weekday, weekdays } from './calendar'

export const units={day:'天',week:'周',month:'月',year:'年'}
export type Rule={unit:keyof typeof units,every:number,days:number[],anchor:string,end:string|null,copy:boolean}
export type Template=Pick<Task['fields'],'title'|'note'|'planned_on'|'due_on'|'project_id'|'priority'>
export type Action='plain'|'save'|'one'|'complete'|'skip'|'restore'|'detach'|'delete'|'stop'
export type Command={action:Action,token:string,finish?:boolean}
export const between=(a:string,b:string)=>(Date.parse(b)-Date.parse(a))/86400000
export const base=(f:Template)=>f.planned_on||f.due_on
export function describeRule(r:Rule) {
  return '每'+(r.every===1?'':' '+r.every+' ')+units[r.unit]+
    (r.unit==='week'?' · '+r.days.map(i=>'周'+weekdays[i]).join('、'):'')
}
export function problem(f:Task['fields']) {
  const r=f.repeat_rule
  if(!r) return ''
  const start=base(f)
  if(!start) return '请先填写计划日或截止日。'
  if(!Number.isInteger(r.every)||r.every<1||r.every>99) return '间隔须为 1–99 的整数。'
  if(start<firstDay||start>lastDay||r.end&&r.end>lastDay) return '请选择 1000 至 9999 年的日期。'
  if(f.planned_on&&f.due_on&&f.due_on<f.planned_on) return '截止日不能早于计划日。'
  if(r.unit==='week'&&!r.days.includes(weekday(r.anchor))) return '请选中起始日对应的周'+weekdays[weekday(r.anchor)]+'，或调整日期。'
  if(r.end&&r.end<(f.occurrence_on||start)) return '结束日期不能早于本次原定日期。'
  return ''
}

// 直接定位目标所在的周期，避免从数年前逐日遍历。月末始终用最初日期。
export function nextDate(r:Rule,from:string):string|null {
  const a=r.anchor
  if(!a||from>lastDay||!r.every) return null
  const min=from>a?from:a
  const gap=between(a,min)
  let ms=0
  if(r.unit==='day') ms=Date.parse(a)+Math.ceil(gap/r.every)*r.every*86400000
  else if(r.unit==='week') {
    const w=weekday(a),span=r.every*7
    const pos=(gap+w)%span
    const chosen=r.days.find(d=>d>=pos)??(span+r.days[0])
    if(!Number.isFinite(chosen)) return null
    ms=Date.parse(min)+(chosen-pos)*86400000
  } else {
    const [y,m,d]=a.split('-').map(Number)
    const months=(Number(min.slice(0,4))-y)*12+Number(min.slice(5,7))-m
    const step=r.every*(r.unit==='year'?12:1)
    let target=m+Math.floor(months/step)*step
    const stamp=()=>Date.UTC(y,target-1,Math.min(d,new Date(Date.UTC(y,target,0)).getUTCDate()))
    ms=stamp()
    if(ms<Date.parse(min)) {target+=step;ms=stamp()}
  }
  if(!Number.isFinite(ms)||ms>Date.parse(lastDay)) return null
  const result=new Date(ms).toISOString().slice(0,10)
  return r.end&&result>r.end?null:result
}
export function following(f:Task['fields'],today:string) {
  const start=f.occurrence_on||base(f)
  if(!start||start>=lastDay||!f.repeat_rule) return null
  return nextDate(f.repeat_rule,start>=today?moveDays(start,1):today)
}
export function template(f:Task['fields']):Template {
  const {title,priority,project_id,planned_on,due_on,note}=f
  return {title,priority,project_id,planned_on,due_on,note}
}
export function occurrence(f:Task['fields'],day:string):Task['fields'] {
  const t=f.carry??template(f)
  const offset=t.planned_on&&t.due_on?between(t.planned_on,t.due_on):0
  return {...t,planned_on:t.planned_on?day:null,due_on:t.due_on?moveDays(day,offset):null,
    note:f.repeat_rule?.copy?t.note:null,completed_at:null,repeat_rule:f.repeat_rule,occurrence_on:day,series_id:f.series_id}
}
export function copyFields(f:Task['fields']):Task['fields'] {
  return {...template(f),steps:f.steps?.map(s=>({...s,id:crypto.randomUUID()})),completed_at:null,repeat_rule:f.repeat_rule?{...f.repeat_rule,anchor:base(f)??''}:null}
}
export function restorable(task:Task,tasks:Task[]) {
  return tasks.find(t=>t.fields.previous_id===task.id&&t.fields.series_id===task.fields.series_id&&
    t.version===1&&!t.fields.completed_at)
}
