import { Editor,names,type Selection,type RecordRow } from './Editor'
import { TaskBoard } from './TaskBoard'
import { views,type View,type Session } from './board'
import { toggleTask } from './toggle'
import type { LeaveRef } from './LeavePrompt'
import { describeRule,type Action } from './repeat'
import { useState } from 'react'
import { CalendarDays, Repeat2, StickyNote, ChevronRight, Clock3, Plus } from 'lucide-react'
import { taskViews } from '../../app/routes'
import { countdown, deadlines, fresh, newTask, priorities, taskLists, type Row, type Task } from './model'
import { HomeCalendar } from './HomeCalendar'
import { useDraft } from './Draft'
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
      {f.repeat_rule&&<span className="task-flag" title={describeRule(f.repeat_rule)}><Repeat2 aria-label={describeRule(f.repeat_rule)} size={15}/></span>}
      {f.note&&<StickyNote className="task-flag" aria-label="有备注" size={15}/>}
      <small data-priority={label}>{label}优先级</small>
    </div>
  })
}

function Due({flow,home,open}:{flow:Workflow,home:boolean,open:Open}) {
  const due=deadlines(flow.data)
  const handled=flow.data.events.filter(e=>e.fields.resolved_at)
  function item(row:Row<'tasks'|'events'>) {
    const date=row.fields.due_on!
    return <div className="deadline" key={row.id}>
      <Clock3/><button className="record-title" onClick={()=>open(row)} title={row.fields.title}>
        <span className={home?'truncate':''}>{row.fields.title}</span>
        {!home && <span className="detail">{names[row.table]} · {date}</span>}
      </button>
      <time dateTime={date} className={date<=flow.today?'urgent':''}>{countdown(date,flow.today)}</time>
      {!home && row.table==='events' && <button className="link" onClick={()=>open({...row,
        fields:{...row.fields,resolved_at:row.fields.resolved_at?null:new Date().toISOString()}},true)}>
        {row.fields.resolved_at?'恢复':'处理'}</button>}
    </div>
  }
  return <section className="panel due">
    <div className="row"><h2><CalendarDays/>截止日期</h2>
      {home?<a className="more" href="#/deadlines">查看全部<ChevronRight/></a>:
        <button className="primary" onClick={()=>open(fresh('events',{title:'',due_on:flow.today,resolved_at:null}))}>新建事件</button>}</div>
    {(home?due.slice(0,3):due).map(item)}
    {!due.length && <p>暂无临近的截止日期</p>}
    {!home && !!handled.length && <><h3>已处理</h3>{handled.map(item)}</>}
  </section>
}

export function Records({flow,route,filters,guard}:{flow:Workflow,route:string,filters:Session,guard:LeaveRef}) {
  const [selection,select]=useState<Selection>()
  const [saved,setSaved]=useState(false)
  if(Object.hasOwn(views,route)) return <TaskBoard flow={flow} view={route as View} session={filters} guard={guard}/>
  const home=route==='#/'
  const projects=route==='#/tasks/projects'
  const lists=taskLists(flow.data.tasks,flow.today,flow.zone)
  const date=flow.now.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long',timeZone:flow.zone})
  const open:Open=(row,immediate,action)=>{
    if (!selection) {setSaved(false);select({row,immediate,action})}
  }
  const details:Details=(row,afterSave,quickToday)=>{
    if(!selection) {setSaved(false);select({row,afterSave,quickToday})}
  }
  const taskList=route!=='#/deadlines' && <section className="panel task-list">
      <div className="row"><h2>{home?'今日任务':taskViews[route as keyof typeof taskViews]}</h2>
        {home?<a className="more" href="#/tasks/all">全部任务<ChevronRight/></a>:
          <button className="primary" onClick={()=>open(fresh('projects',{name:'',archived_at:null}))}>新建课题</button>}
      </div>
      {projects?<>{flow.data.projects.map(p=><div className="project" key={p.id}>
        <button className="record-title" onClick={()=>open(p)}>{p.fields.name}</button>
        {p.fields.archived_at?<span>已归档</span>:<>
          <button className="link" onClick={()=>open(p)}>改名</button>
          <button className="link" onClick={()=>{if(confirm('归档课题并保留已有任务关联？'))
            open({...p,fields:{...p.fields,archived_at:new Date().toISOString()}},true)}}>归档</button></>}
      </div>)}{!flow.data.projects.length && <p>暂无课题</p>}</>:<>
        <HomeRows rows={lists.current.slice(0,4)} flow={flow} open={open}/>
        {!lists.current.length && <p>暂无任务</p>}
      </>}
    </section>
  return <>
    {!home && <div className="views">{Object.entries({...taskViews,'#/deadlines':'截止日期'}).map(([hash,name])=>
      <a key={hash} href={hash} aria-current={route===hash?'page':undefined}>{name}</a>)}</div>}
    {selection && <Editor flow={flow} selection={selection} close={ok=>{select(undefined);setSaved(!!ok)}}/>}
    {home?<div className="home-plan">
      <section className="today">
        <div className="row"><h1>{date}</h1><span role="status">{lists.progress}</span></div>
        <QuickTask flow={flow} details={details}/>
      </section>
      {taskList}
      <HomeCalendar flow={flow} details={details}/>
    </div>:taskList}
    {(home || route==='#/deadlines') && <Due home={home} flow={flow} open={open}/>}
    <div className="sync result" aria-live="polite">{saved?'已同步':selection?.immediate?'正在处理…':''}</div>
  </>
}
