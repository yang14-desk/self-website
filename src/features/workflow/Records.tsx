import { Editor,type Selection,type RecordRow } from './Editor'
import {StepCount} from './Steps'
import {ProjectBoard} from './Projects'
import { TaskBoard } from './TaskBoard'
import { views,type View,type Session } from './board'
import { toggleTask } from './toggle'
import type { LeaveRef } from './LeavePrompt'
import { describeRule,type Action } from './repeat'
import { useContext,useState } from 'react'
import { CalendarDays, Repeat2, StickyNote, ChevronRight, Clock3, Plus } from 'lucide-react'
import { DeadlineBoard } from './DeadlineBoard'
import { countdown, deadlines, newTask, priorities, taskLists, type Row, type Task } from './model'
import { HomeCalendar } from './HomeCalendar'
import { DirtyContext,useDraft } from './Draft'
import type { Workflow } from './useWorkflow'

type Details=(row:Task,afterSave:()=>void,quickToday?:string)=>void
type Open=(row:RecordRow,immediate?:boolean,action?:Action)=>void

function QuickTask({flow,details}:{flow:Workflow,details:Details}) {
  const [synced,setSynced]=useState(false)
  const blank=()=>newTask(flow.today)
  const {draft,edit,replace,save,saving,issue,feedback}=useDraft(flow,blank,()=>{
    replace(blank())
    setSynced(true)
  })
  const title=draft.fields.title.trim()
  return <>
    <form className="add" onSubmit={e=>{
      e.preventDefault()
      if (title && !issue) void save(false,{...draft,fields:{...draft.fields,title,planned_on:flow.today}})
    }}>
      <button type="button" className="open-details" disabled={saving||issue}
        onClick={()=>details({...draft,fields:{...draft.fields,planned_on:flow.today}},()=>{replace(blank());setSynced(true)},flow.today)}>详情</button>
      <input aria-label="今日任务标题" placeholder="添加今日任务…" value={draft.fields.title} readOnly={saving}
        onChange={e=>{
          if (!e.target.value) replace(blank())
          else edit({title:e.target.value})
          setSynced(false)
        }} autoComplete="off"/>
      <button disabled={saving||issue||!title}><Plus size={18}/>添加</button>
    </form>
    {synced?<div className="sync" aria-live="polite">已同步</div>:feedback}
  </>
}

function HomeRows({rows,flow,open}:{rows:Task[],flow:Workflow,open:Open}) {
  return rows.map(t=>{
    const f=t.fields
    const label=priorities[f.priority]
    return <div className="task" key={t.id}>
      <input type="checkbox" checked={false} aria-label={'完成 '+f.title} onChange={()=>toggleTask(t,flow,open)}/>
      <button className="record-title" onClick={()=>open(t)} title={f.title}>
        <span className="truncate">{f.title}</span>
      </button>
      <StepCount steps={f.steps}/>
      {f.repeat_rule&&<span className="task-flag" title={describeRule(f.repeat_rule)}><Repeat2 aria-label={describeRule(f.repeat_rule)} size={15}/></span>}
      {f.note&&<StickyNote className="task-flag" aria-label="有备注" size={15}/>}
      <small data-priority={label}>{label}优先级</small>
    </div>
  })
}

function HomeDue({flow,open}:{flow:Workflow,open:Open}) {
  const due=deadlines(flow.data).slice(0,3)
  return <section className="panel due">
    <div className="row"><h2><CalendarDays/>截止日期</h2>
      <a className="more" href="#/deadlines">查看全部<ChevronRight/></a></div>
    {due.map(row=>{
      const date=row.fields.due_on!
      return <div className="deadline" key={row.table+row.id}>
        <Clock3/><button className="record-title" onClick={()=>open(row)} title={row.fields.title}>
          <span className="truncate">{row.fields.title}</span>
        </button>
        <time dateTime={date} className={date<=flow.today?'urgent':''}>{countdown(date,flow.today)}</time>
      </div>
    })}
    {!due.length && <p>暂无临近的截止日期</p>}
  </section>
}

export function Records({flow,route,filters,guard}:{flow:Workflow,route:string,filters:Session,guard:LeaveRef}) {
  const [selection,select]=useState<Selection>()
  const [saved,setSaved]=useState(false)
  const [deleting,setDeleting]=useState(false)
  const mark=useContext(DirtyContext)
  async function removeProject(project:Row<'projects'>) {
    if(selection||deleting) return
    setSaved(false)
    const key=Symbol()
    mark(key,true)
    setDeleting(true)
    try {
      const result=await flow.save(project,true)
      if(flow.session.aborted) return
      if(result.status==='deleted') setSaved(true)
      else if(result.status==='missing') alert('该课题已在其他设备删除。')
      else alert('课题已在其他设备修改，本次未删除。请核对最新内容后再试。')
    } catch {
      if(!flow.session.aborted) alert('未能确认删除结果，请刷新核对后再试。')
    } finally {
      mark(key,false)
      setDeleting(false)
    }
  }
  if(Object.hasOwn(views,route)) return <TaskBoard flow={flow} view={route as View} session={filters} guard={guard}/>
  const open:Open=(row,immediate,action)=>{
    if (!selection) {setSaved(false);select({row,immediate,action})}
  }
  const details:Details=(row,afterSave,quickToday)=>{
    if(!selection) {setSaved(false);select({row,afterSave,quickToday})}
  }
  return <>
    {selection && <Editor flow={flow} selection={selection} close={ok=>{select(undefined);setSaved(!!ok)}}/>}
    {route==='#/'&&<HomeRecords flow={flow} open={open} details={details}/>}
    {route==='#/tasks/projects'&&<ProjectBoard flow={flow} open={open} session={filters} remove={removeProject} busy={deleting}/>}
    {route==='#/deadlines'&&<DeadlineBoard flow={flow} open={open} session={filters}/>}
    <div className="sync result" aria-live="polite">{deleting?'正在删除课题…':saved?'已同步':selection?.immediate?'正在处理…':''}</div>
  </>
}

function HomeRecords({flow,open,details}:{flow:Workflow,open:Open,details:Details}){
  const lists=taskLists(flow.data.tasks,flow.today,flow.zone)
  const date=flow.now.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long',timeZone:flow.zone})
  return <>
    <div className="home-plan">
      <section className="today">
        <div className="row"><h1>{date}</h1><span role="status">{lists.progress}</span></div>
        <QuickTask flow={flow} details={details}/>
      </section>
      <section className="panel task-list">
        <div className="row"><h2>今日任务</h2>
          <a className="more" href="#/tasks/all">全部任务<ChevronRight/></a>
        </div>
        <HomeRows rows={lists.current.slice(0,4)} flow={flow} open={open}/>
        {!lists.current.length && <p>暂无任务</p>}
      </section>
      <HomeCalendar flow={flow} details={details}/>
    </div>
    <HomeDue flow={flow} open={open}/>
  </>
}
