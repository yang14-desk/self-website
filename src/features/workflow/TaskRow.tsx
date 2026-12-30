import {useLayoutEffect,useRef,useState} from 'react'
import {CalendarDays,Copy,Ellipsis,Folder,Repeat2,StickyNote,Trash2,X} from 'lucide-react'
import {countdown,priorities,type Task} from './model'
import {describeRule} from './repeat'
import {moveDays} from './calendar'
import {nextMonday} from './board'
import {StepCount} from './Steps'
import {Projects} from './TaskFilters'
import type {Workflow} from './useWorkflow'
import type {Patch} from './Editor'

type Props={
  task:Task,flow:Workflow,selected:boolean,open:()=>void,toggle:()=>void,
  change:(patch:Patch,single?:boolean)=>void,copy:()=>void,remove:()=>void
  batch?:{checked:boolean,busy:boolean,toggle:()=>void}
}
function Actions({task,flow,change,copy,remove,close}:Props&{close:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{ref.current?.showModal()},[])
  const {fields:f}=task
  const [scope,setScope]=useState('')
  const [date,setDate]=useState(f.planned_on??'')
  const days=[['今天',flow.today],['明天',moveDays(flow.today,1)],['下周一',nextMonday(flow.today)],['清空','']]
  const history=f.series_id&&f.completed_at
  function run(action:()=>void){
    ref.current?.close()
    close()
    action()
  }
  function patch(fields:Patch) {
    run(()=>change(fields,f.series_id?scope==='one':undefined))
  }
  return <dialog ref={ref} className="editor task-menu" aria-label="任务操作" onCancel={close} onClick={e=>{
    if(e.target===ref.current) {
      const box=ref.current.getBoundingClientRect()
      if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom) close()
    }
  }}>
    <div className="row"><h2>任务操作</h2><button aria-label="关闭操作" onClick={()=>run(()=>{})}><X size={18}/></button></div>
    <p>{f.title}</p>
    {!history&&<>
      {f.series_id&&<label>修改范围<select value={scope} onChange={e=>setScope(e.target.value)}>
        <option value="">请先选择范围</option><option value="one">仅本次</option><option value="all">本次及以后</option>
      </select></label>}
      <fieldset disabled={!!f.series_id&&!scope}>
        <legend>调整计划日</legend>
        <div className="row">{days.map(([label,day])=><button key={label} onClick={()=>patch({planned_on:day||null})}>{label}</button>)}</div>
        <div className="row">
          <input type="date" aria-label="自选计划日" value={date} onChange={e=>setDate(e.target.value)}/>
          <button disabled={!date} onClick={()=>patch({planned_on:date})}>自选日期</button>
        </div>
        <label>移动课题<select value={f.project_id??''} onChange={e=>patch({project_id:e.target.value||null})}>
          <option value="">无课题</option><Projects data={flow.data} active/>
          {flow.data.projects.filter(p=>p.fields.archived_at&&p.id===f.project_id).map(p=>
            <option key={p.id} value={p.id} disabled>{p.fields.name}（已归档）</option>)}
        </select></label>
      </fieldset>
    </>}
    <div className="row actions">
      <button className="danger" onClick={()=>run(remove)}><Trash2 size={15}/>{f.series_id&&!history?'删除并停止':'删除任务'}</button>
      <button onClick={()=>run(copy)}><Copy size={15}/>复制任务</button>
    </div>
  </dialog>
}

export function TaskRow(props:Props) {
  const {task,flow,selected,open,toggle,change,batch}=props
  const [menu,setMenu]=useState(false)
  const f=task.fields
  const project=flow.data.projects.find(p=>p.id===f.project_id)
  const rule=f.repeat_rule&&describeRule(f.repeat_rule)
  const label=priorities[f.priority]
  const deleteLabel=f.series_id&&!f.completed_at?'删除本次并停止重复':'删除任务'
  const history=f.series_id&&f.completed_at
  return <div className="task board-row" data-batch={!!batch} data-selected={batch?.checked??selected} data-id={task.id}>
    {batch?<label className="batch-task">
      <input type="checkbox" checked={batch.checked} disabled={batch.busy} aria-label={'选择任务 '+f.title} onChange={batch.toggle}/>
      <span className={f.completed_at?'batch-done':undefined}>{f.title}</span>
    </label>:<>
      <input type="checkbox" checked={!!f.completed_at} aria-label={(f.completed_at?'恢复 ':'完成 ')+f.title} onChange={toggle}/>
      <button className="record-title" onClick={open} aria-pressed={selected}><span>{f.title}</span></button>
    </>}
    {history||batch?<small data-priority={label}>{label}优先级</small>:
      <select aria-label={'调整优先级 '+f.title} data-priority={label} value={f.priority}
        onChange={e=>change({priority:e.target.value as typeof f.priority})}>
        {Object.entries(priorities).map(([key,text])=><option key={key} value={key}>{text}优先级</option>)}
      </select>}
    {!batch&&<>
      <button className="row-delete" aria-label={deleteLabel+' '+f.title} title={deleteLabel} onClick={props.remove}>
        <Trash2 size={17}/>
      </button>
      <button className="row-more" aria-label={'更多操作 '+f.title} aria-haspopup="dialog" onClick={()=>setMenu(true)}><Ellipsis size={19}/></button>
    </>}
    <div className="task-meta">
      <StepCount steps={f.steps}/>
      {project&&<span className="tag" data-color={project.fields.color}><Folder size={13}/>{project.fields.name}{project.fields.archived_at?'（已归档）':''}</span>}
      {f.planned_on&&(batch?<span><CalendarDays size={13}/>计划 {f.planned_on}</span>:
        <button disabled={!!history} onClick={()=>setMenu(true)}><CalendarDays size={13}/>计划 {f.planned_on}</button>)}
      {f.due_on&&!f.completed_at&&<time dateTime={f.due_on} title={'截止 '+f.due_on}
        className={f.due_on<flow.today?'late':f.due_on===flow.today?'due-now':''}>{countdown(f.due_on,flow.today)}</time>}
      {f.due_on&&f.completed_at&&<time>截止 {f.due_on}</time>}
      {rule&&<span className="task-flag"><Repeat2 size={14}/>{rule}</span>}
      {f.note&&<span className="task-flag"><StickyNote size={13}/>有备注</span>}
      {f.completed_at&&<time>完成于 {new Date(f.completed_at).toLocaleTimeString('zh-CN',{timeZone:flow.zone,hour:'2-digit',minute:'2-digit'})}</time>}
    </div>
    {menu&&<Actions {...props} close={()=>setMenu(false)}/>}
  </div>
}
