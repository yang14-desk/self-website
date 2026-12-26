import {listViews as views} from '../../app/routes'
import {moveDays,weekday} from './calendar'
import {taskLists,workDay,newTask,type Task,type Snapshot} from './model'

export {views}
export type View=keyof typeof views
export const defaults={query:'',project:'',priority:'',kind:'',field:'planned_on',period:'',start:'',end:'',sort:''}
export type Filters=typeof defaults
type PanelState={query:string,folded:Record<string,boolean>}
export type PanelKey='projects'|'deadlines'|`project:${string}`
export type Session=Partial<Record<View,Filters>> & {panels?:Partial<Record<PanelKey,PanelState>>}
export const nextMonday=(day:string)=>moveDays(day,7-weekday(day))
export function initialTask(view:View,day:string,project:string,data:Snapshot) {
  return newTask(view==='#/tasks'?day:view==='#/tasks/future'?moveDays(day,1):null,
    data.projects.find(p=>p.id===project&&!p.fields.archived_at)?.id)
}
export function duplicate(task:Task,data:Snapshot) {
  const {priority,title,note,project_id}=task.fields
  const row=initialTask('#/tasks/all','',project_id??'',data)
  return {...row,fields:{...row.fields,title,note,priority,steps:task.fields.steps?.map(s=>({...s,id:crypto.randomUUID(),completed_at:null}))}}
}
const rank={high:0,medium:1,low:2}
const byDate=(a:string|null,b:string|null)=>a===b?0:!a?1:!b?-1:a<b?-1:1
function compare(a:Task,b:Task,sort:string,history:boolean) {
  const x=a.fields,y=b.fields
  const due=byDate(x.due_on,y.due_on),plan=byDate(x.planned_on,y.planned_on)
  const priority=rank[x.priority]-rank[y.priority]
  const created=(t:Task)=>t.created_at?Date.parse(t.created_at):0
  const first=sort==='created'?created(b)-created(a):sort==='planned'?plan:sort==='due'?due:
    !sort&&history?Date.parse(y.completed_at!)-Date.parse(x.completed_at!):priority
  return first||priority||due||plan||a.id.localeCompare(b.id)
}

export function board(data:Snapshot,view:View,day:string,zone:string,filters=defaults) {
  const lists=taskLists(data.tasks,day,zone)
  const projects=new Map(data.projects.map(p=>[p.id,p.fields.name]))
  const monday=moveDays(day,-weekday(day)),next=nextMonday(day)
  const tomorrow=moveDays(day,1)
  const query=filters.query.trim().toLowerCase()
  const finished=(t:Task)=>workDay(zone,t.fields.completed_at!)
  const history=view==='#/tasks/done'
  const today=view==='#/tasks'
  const source=history?lists.done:today?[...lists.current,...lists.done.filter(t=>finished(t)===day)]:
    view==='#/tasks/future'?lists.future:lists.active
  function matches(t:Task) {
    const f=t.fields
    const {project,priority,kind,period,field,start,end}=filters
    if(project && project!==(f.project_id??'none') || priority && priority!==f.priority ||
      kind && (kind==='repeat')!==!!f.repeat_rule) return false
    if(query&&![f.title,f.note,projects.get(f.project_id??'')].some(s=>s?.toLowerCase().includes(query))) return false
    if(!period) return true
    const date=history?finished(t):field==='due_on'?f.due_on:f.planned_on
    if(!date) return false
    if(period==='today') return date===day
    if(period==='week') return date>=monday&&date<=moveDays(monday,6)
    if(period==='month') return date.slice(0,7)===day.slice(0,7)
    return (!start||date>=start)&&(!end||date<=end)
  }

  const labels=today?['已逾期','今天截止','今日计划','今日已完成']:
    view==='#/tasks/all'?['截止逾期','计划已过','有日期','待安排']:['明天','本周剩余','下周','更晚']
  function group(t:Task) {
    if(history) return finished(t)
    const {due_on:due,planned_on:plan,completed_at}=t.fields
    const late=due&&due<day
    if(today) return labels[completed_at?3:late?0:due===day?1:2]
    if(view==='#/tasks/all') return labels[late?0:plan&&plan<day?1:plan||due?2:3]
    const first=[plan,due].filter((d):d is string=>!!d&&d>day).sort()[0]
    return labels[first===tomorrow?0:first<next?1:first<moveDays(next,7)?2:3]
  }
  const buckets=new Map<string,Task[]>()
  for(const row of source) {
    if(!matches(row)) continue
    const key=group(row)
    if(!buckets.has(key)) buckets.set(key,[])
    buckets.get(key)!.push(row)
  }
  const order=history?[...buckets.keys()].sort().reverse():labels
  const groups=order.filter(key=>buckets.has(key)).map(key=>({
    key,rows:buckets.get(key)!.sort((a,b)=>compare(a,b,filters.sort,history||key==='今日已完成'))
  }))
  return {groups,empty:!source.length,progress:lists.progress,count:lists.count,total:lists.total}
}
