import type { Rule, Template } from './repeat'
export const priorities = {high:'高',medium:'中',low:'低'}
export type Step={id:string,title:string,completed_at:string|null}
export const colors={blue:'蓝色',teal:'青色',violet:'紫色',amber:'橙色',rose:'玫红',slate:'灰色'}
export type Fields = {
  tasks: {title:string, project_id:string|null, planned_on:string|null, due_on:string|null,
    priority:keyof typeof priorities, completed_at:string|null,
    note?:string|null, repeat_rule?:Rule|null, occurrence_on?:string|null, series_id?:string|null,
    previous_id?:string|null, steps?:Step[], carry?:(Template & {step_titles?:string[]})|null}
  projects: {name:string, archived_at:string|null,description?:string|null,color?:keyof typeof colors}
  events: {title:string, due_on:string, resolved_at:string|null}
  notes: {body:string,is_pinned?:boolean,project_id?:string|null,tags?:string[]}
}
export type Table = keyof Fields
type Meta = {id:string, version:number, updated_at:string, created_at?:string}
export type Row<K extends Table=Table> = {
  [T in K]: Meta & {table:T, fields:Fields[T]}
}[K]
export type Task = Row<'tasks'>
export type Snapshot = {[T in Table]:Row<T>[]}
export const empty:Snapshot = {tasks:[],projects:[],events:[],notes:[]}

export function fresh<K extends Table>(table:K,fields:Fields[K]):Row<K> {
  return {table,fields,id:crypto.randomUUID(),version:0,updated_at:''} as Row<K>
}
export function newTask(day:string|null,project_id:string|null=null) {
  return fresh('tasks',{title:'',note:null,priority:'medium',planned_on:day,due_on:null,completed_at:null,project_id})
}

export function workDay(zone:string, instant:Date|string=new Date()) {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'})
    .format(new Date(instant))
}

export function countdown(due:string,today:string) {
  const days=(Date.parse(due)-Date.parse(today))/86400000
  return days<0?'逾期 '+(-days)+' 天':days===0?'今天截止':'剩 '+days+' 天'
}

export function taskLists(tasks:Task[],today:string,zone:string) {
  const active=tasks.filter(t=>!t.fields.completed_at)
  const current=active.filter(({fields:f})=>f.planned_on===today || (f.due_on && f.due_on<=today))
  const ids=new Set(current.map(t=>t.id))
  const future=active.filter(({id,fields:f})=>!ids.has(id) && ((f.planned_on??'')>today || (f.due_on??'')>today))
  const done=tasks.filter(t=>t.fields.completed_at)
    .sort((a,b)=>Date.parse(b.fields.completed_at!)-Date.parse(a.fields.completed_at!))
  const count=done.filter(t=>workDay(zone,t.fields.completed_at!)===today).length
  const total=count+current.length
  return {active,current,future,done,count,total,progress:total?'已完成 '+count+' / '+total:'今天还没有安排'}
}

export function deadlines({tasks,events}:Snapshot) {
  return [...tasks.filter(t=>!t.fields.completed_at && t.fields.due_on),...events.filter(e=>!e.fields.resolved_at)]
    .sort((a,b)=>a.fields.due_on!.localeCompare(b.fields.due_on!))
}
