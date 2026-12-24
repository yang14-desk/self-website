import {TaskOptions,changeDates} from './TaskOptions'
import {describeRule,following,problem,restorable,type Action} from './repeat'
import { useEffect, useRef, useState } from 'react'
import { CalendarDays, Repeat2, StickyNote, ChevronRight, Clock3, Plus, X } from 'lucide-react'
import { taskViews } from '../../app/routes'
import { countdown, deadlines, fresh, newTask, priorities, taskLists, type Row, type Task } from './model'
import { HomeCalendar } from './HomeCalendar'
import { useDraft } from './Draft'
import type { Workflow } from './useWorkflow'

type RecordRow=Row<'tasks'|'events'|'projects'>
type Selection={row:RecordRow,immediate?:boolean,action?:Action,afterSave?:()=>void,quickToday?:string}
type Details=(row:Task,afterSave:()=>void,quickToday?:string)=>void
type Open=(row:RecordRow,immediate?:boolean,action?:Action)=>void
const names={tasks:'任务',events:'事件',projects:'课题'}

function Editor({flow,selection,close}:{flow:Workflow,selection:Selection,close:(success?:boolean)=>void}) {
  const {draft,edit,phase,save,issue,saving,dirty,feedback}=useDraft(flow,()=>selection.row,()=>{selection.afterSave?.();close(true)},()=>close())
  const dialog=useRef<HTMLDialogElement>(null)
  const name=names[draft.table]
  const task=draft.table==='tasks'?draft:undefined
  const original=flow.data.tasks.find(t=>t.id===task?.id)??task
  const [single,setSingle]=useState(!!task?.fields.carry)
  const one=!!task?.fields.series_id&&single
  const history=!!(task?.fields.series_id&&task.fields.completed_at&&!selection.immediate)
  const series=!!task?.fields.series_id&&!history&&!selection.immediate
  const valid=draft.table==='projects'?draft.fields.name.trim():draft.fields.title.trim() &&
    (draft.table==='tasks'?!problem(draft.fields):draft.fields.due_on)
  const instant=selection.immediate&&!!selection.action&&draft.id===selection.row.id
  const visible=!selection.immediate || !['clean','saving'].includes(phase) || issue
  useEffect(()=>{
    if (selection.immediate) void save(false,undefined,selection.action)
  },[])
  useEffect(()=>{
    if (visible) dialog.current?.showModal()
  },[visible])
  function cancel() {
    if (!saving && (!dirty || confirm('放弃尚未保存的修改？'))) close()
  }
  return <dialog ref={dialog} className={'editor'+(task?' task-editor':'')+(task?.fields.repeat_rule&&!history?' with-rule':'')} aria-label={name+'详情'} onCancel={e=>{e.preventDefault();cancel()}}>
    <div className="row"><h2>{draft.version?'编辑':'新建'}{name}</h2>
      <button onClick={cancel} disabled={saving} aria-label="关闭"><X size={19}/></button></div>
    <form className="edit-fields" id="record" onSubmit={e=>{
      e.preventDefault()
      if (!valid || issue || history || instant) return
      if(selection.quickToday&&selection.quickToday!==flow.today&&task?.fields.planned_on===selection.quickToday&&
        !confirm('工作日已变更。仍保存到 '+selection.quickToday+'？')) return
      if(series&&!task?.fields.repeat_rule&&!confirm('停止重复并保留本次任务？')) return
      const value=draft.table==='projects'?{name:draft.fields.name.trim()}:{title:draft.fields.title.trim()}
      void save(false,{...draft,fields:{...draft.fields,...value}} as RecordRow,one?'one':undefined)
    }}>
      <fieldset disabled={saving||history||instant}>
        {draft.table==='projects'?<label>课题名称<input autoFocus value={draft.fields.name}
          onChange={e=>edit({name:e.target.value})}/></label>:
          <label>{name}标题<input autoFocus value={draft.fields.title} onChange={e=>edit({title:e.target.value})}/></label>}
        {draft.table==='tasks' && <>
          <label>计划日<input type="date" value={draft.fields.planned_on??''} onChange={e=>edit(changeDates(draft.fields,{planned_on:e.target.value||null},one))}/></label>
          <label>截止日<input type="date" value={draft.fields.due_on??''} onChange={e=>edit(changeDates(draft.fields,{due_on:e.target.value||null},one))}/></label>
          <label>课题<select value={draft.fields.project_id??''} onChange={e=>edit({project_id:e.target.value||null})}>
            <option value="">无课题</option>
            {flow.data.projects.filter(p=>!p.fields.archived_at || p.id===draft.fields.project_id)
              .map(p=><option key={p.id} value={p.id}>{p.fields.name}{p.fields.archived_at?'（已归档）':''}</option>)}
          </select></label>
          <label>优先级<select value={draft.fields.priority} onChange={e=>edit({priority:e.target.value as Task['fields']['priority']})}>
            {Object.entries(priorities).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </select></label>
          <TaskOptions key={draft.id+':'+draft.version} fields={draft.fields} today={flow.today} edit={edit}
            original={original!.fields} one={one} scope={setSingle} history={history}/>
        </>}
        {draft.table==='events' && <label>截止日<input required type="date" value={draft.fields.due_on}
          onChange={e=>edit({due_on:e.target.value})}/></label>}
      </fieldset>
    </form>
    {selection.immediate && <p>本页操作为{selection.row.table==='projects'?'归档课题':
      selection.row.table==='events'?(selection.row.fields.resolved_at?'处理事件':'恢复事件'):
      selection.row.fields.completed_at?'完成任务':'恢复任务'}</p>}
    {feedback}
    <div className="row actions">
      {series&&<button className="link" disabled={saving||issue||dirty}
        onClick={()=>{const next=following(task!.fields,flow.today)
          if(confirm('跳过本次，不计入已完成。'+(next?'下次为 '+next+'。':'本次是最后一次，将结束重复。'))) void save(true,undefined,'skip')}}>跳过本次</button>}
      {series&&<button className="danger" disabled={saving||issue}
        onClick={()=>{if(confirm('删除本次并停止重复？已完成的历史将保留。')) void save(true,undefined,'delete')}}>删除并停止</button>}
      {!instant&&!series&&!!draft.version && draft.table!=='projects' && <button className="danger" disabled={saving||issue}
        onClick={()=>{if (confirm('确认删除这条'+name+'？')) void save(true)}}>删除{name}</button>}
      <button onClick={cancel} disabled={saving}>{history||instant?'关闭':'取消'}</button>
      {!instant&&!history&&<button className="primary" form="record" disabled={saving||issue||!valid}>保存{name}</button>}
    </div>
  </dialog>
}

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

function TaskRows({rows,flow,open,home}:{rows:Task[],flow:Workflow,open:Open,home:boolean}) {
  return rows.map(t=>{
    const f=t.fields
    const project=flow.data.projects.find(p=>p.id===f.project_id)
    const label=priorities[f.priority]
    const info=[f.repeat_rule&&describeRule(f.repeat_rule),project && project.fields.name+(project.fields.archived_at?'（已归档）':''),
      f.planned_on && '计划 '+f.planned_on,f.due_on && '截止 '+f.due_on,
      f.completed_at && '完成于 '+new Date(f.completed_at).toLocaleString('zh-CN',{timeZone:flow.zone})]
      .filter(Boolean).join(' · ')
    return <div className="task" key={t.id}>
      <input type="checkbox" checked={!!f.completed_at} aria-label={(f.completed_at?'恢复 ':'完成 ')+f.title}
        onChange={()=>{
          let action:Action|undefined
          if(f.series_id&&f.completed_at) {
            action=restorable(t,flow.data.tasks)?'restore':'detach'
            if(!confirm(action==='restore'?'恢复本次，并撤回尚未修改的下一次任务？':'后续安排已变化或结束。恢复为独立待办，保留现有安排？')) return
          } else if(f.repeat_rule) {
            action='complete'
            const next=following(f,flow.today)
            if(next!==following(f,'1000-01-01')&&!confirm('已错过部分日期，将跳过漏期。'+(next?'下次为 '+next:'本次完成后结束。'))) return
          }
          open({...t,fields:{...f,completed_at:f.completed_at?null:new Date().toISOString()}},true,action)
        }}/>
      <button className="record-title" onClick={()=>open(t)} title={f.title}>
        <span className={home?'truncate':''}>{f.title}</span>{!home && info && <span className="detail">{info}</span>}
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

export function Records({flow,route}:{flow:Workflow,route:string}) {
  const [selection,select]=useState<Selection>()
  const [saved,setSaved]=useState(false)
  const [filter,setFilter]=useState('')
  const home=route==='#/'
  const projects=route==='#/tasks/projects'
  const all=route==='#/tasks/all'
  const lists=taskLists(flow.data.tasks,flow.today,flow.zone)
  const rows=all?lists.active.filter(t=>!filter || t.fields.project_id===filter):
    route==='#/tasks/done'?lists.done:route==='#/tasks/future'?lists.future:home?lists.current.slice(0,4):lists.current
  const scheduled=(t:Task)=>!all || !!(t.fields.planned_on || t.fields.due_on)
  const unscheduled=rows.filter(t=>!scheduled(t))
  const date=flow.now.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long',timeZone:flow.zone})
  const open:Open=(row,immediate,action)=>{
    if (!selection) {setSaved(false);select({row,immediate,action})}
  }
  const details:Details=(row,afterSave,quickToday)=>{
    if(!selection) {setSaved(false);select({row,afterSave,quickToday})}
  }
  const taskList=route!=='#/deadlines' && <section className="panel task-list">
      <div className="row"><h2>{home?'今日任务':taskViews[route as keyof typeof taskViews]}</h2>
        {home?<a className="more" href="#/tasks/all">全部任务<ChevronRight/></a>:projects?
          <button className="primary" onClick={()=>open(fresh('projects',{name:'',archived_at:null}))}>新建课题</button>:
          route!=='#/tasks/done' && <button className="primary" onClick={()=>open(newTask(route==='#/tasks'?flow.today:null,
            flow.data.projects.find(p=>p.id===filter&&!p.fields.archived_at)?.id))}>新建任务</button>}
      </div>
      {projects?<>{flow.data.projects.map(p=><div className="project" key={p.id}>
        <button className="record-title" onClick={()=>open(p)}>{p.fields.name}</button>
        {p.fields.archived_at?<span>已归档</span>:<>
          <button className="link" onClick={()=>open(p)}>改名</button>
          <button className="link" onClick={()=>{if(confirm('归档课题并保留已有任务关联？'))
            open({...p,fields:{...p.fields,archived_at:new Date().toISOString()}},true)}}>归档</button></>}
      </div>)}{!flow.data.projects.length && <p>暂无课题</p>}</>:<>
        {all && <select className="project-filter" aria-label="按课题筛选" value={filter} onChange={e=>setFilter(e.target.value)}>
          <option value="">全部课题</option>{flow.data.projects.map(p=><option key={p.id} value={p.id}>
            {p.fields.name}{p.fields.archived_at?'（已归档）':''}</option>)}</select>}
        <TaskRows rows={rows.filter(scheduled)} home={home} flow={flow} open={open}/>
        {!!unscheduled.length && <><h3>待安排</h3><TaskRows rows={unscheduled} home={home} flow={flow} open={open}/></>}
        {!rows.length && <p>暂无任务</p>}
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
