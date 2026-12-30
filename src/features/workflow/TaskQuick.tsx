import {useEffect,useRef,useState,useImperativeHandle,type Ref} from 'react'
import {Plus,CalendarDays} from 'lucide-react'
import {moveDays} from './calendar'
import {initialTask,type View} from './board'
import {priorities,type Task} from './model'
import {useDraft} from './Draft'
import {Projects} from './TaskFilters'
import type {Workflow} from './useWorkflow'
import {LeavePrompt,useLeavePrompt,type LeaveGuard} from './LeavePrompt'
import type {Selection} from './Editor'

export function TaskQuick({flow,view,project,open,synced,locked,ref}:{
  flow:Workflow,view:View,project:string,open:(selection:Selection)=>void,synced:(row:Task)=>void,locked:boolean,ref:Ref<LeaveGuard>
}) {
  const blank=()=>initialTask(view,flow.today,project,flow.data)
  const input=useRef<HTMLInputElement>(null)
  const composing=useRef(false)
  const [day,setDay]=useState(flow.today)
  const prompt=useLeavePrompt<Task>()
  const [options,setOptions]=useState(false)
  const {draft,replace,edit,feedback,save,saving,dirty,issue,phase}=useDraft(flow,blank,row=>{
    if(row) synced(row)
    clear()
    prompt.finish(row)
  })
  function clear(){
    replace(blank())
    setDay(flow.today)
    requestAnimationFrame(()=>input.current?.focus())
  }
  const f=draft.fields,title=f.title.trim()
  const projectId=flow.data.projects.find(p=>p.id===project&&!p.fields.archived_at)?.id??null
  const planLabel=!f.planned_on?'无日期':f.planned_on===flow.today?'今天':
    f.planned_on===moveDays(flow.today,1)?'明天':f.planned_on
  useEffect(()=>{
    if(!dirty){replace(blank());setDay(flow.today)}
  },[flow.today,projectId,dirty])
  useEffect(()=>{
    if(phase==='failed'||issue) prompt.cancel()
  },[phase,issue])
  const selected=flow.data.projects.find(p=>p.id===f.project_id)
  const unavailable=!!f.project_id&&(!selected||!!selected.fields.archived_at)
  const blocked=saving||issue||locked
  function submit(){
    if(!title||blocked||unavailable||composing.current) return
    void save(false,{...draft,fields:{...f,title}})
  }
  useImperativeHandle(ref,()=>resume=>{
    if(!dirty) return false
    if(!saving) prompt.ask(()=>setTimeout(resume))
    return true
  })
  return <>
    <form className="board-add" onSubmit={e=>{e.preventDefault();submit()}}>
      <Plus size={18}/>
      <input ref={input} placeholder="添加任务，按回车保存" aria-label="快速添加" autoComplete="off"
        value={f.title} readOnly={blocked} onChange={e=>{
          if(!e.target.value&&f.project_id===projectId&&f.priority==='medium'&&f.planned_on===blank().fields.planned_on) clear()
          else edit({title:e.target.value})
        }}
        onCompositionStart={()=>{composing.current=true}} onCompositionEnd={()=>{composing.current=false}}
        onKeyDown={e=>{
          if(e.key==='Enter'&&(e.nativeEvent.isComposing||composing.current||e.keyCode===229||e.repeat)) e.preventDefault()
        }}/>
      <button type="button" className="quick-options" aria-expanded={options} aria-label="快添选项" onClick={()=>setOptions(!options)}><CalendarDays size={14}/>{planLabel}</button>
      <button type="button" className="quick-detail" disabled={blocked}
        onClick={()=>open({row:draft,afterSave:clear})}>详情</button>
      <button className="quick-submit" disabled={blocked||unavailable||!title}>添加</button>
      <fieldset hidden={!options} disabled={blocked}>
        <label>计划日<input type="date" value={f.planned_on??''} onChange={e=>edit({planned_on:e.target.value||null})}/></label>
        <label>课题<select value={f.project_id??''} onChange={e=>edit({project_id:e.target.value||null})}>
          <option value="">无课题</option>{unavailable&&<option disabled value={f.project_id!}>{selected?'已归档':'已删除'}</option>}<Projects data={flow.data} active/>
        </select></label>
        <label>优先级<select value={f.priority} onChange={e=>edit({priority:e.target.value as typeof f.priority})}>
          {Object.entries(priorities).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select></label>
        <button type="button" onClick={clear}>重置</button>
      </fieldset>
    </form>
    {unavailable&&<p role="alert">{selected?'课题已归档':'课题已删除'}，请重新选择课题。</p>}
    {dirty&&day!==flow.today&&<div className="rule-error">工作日已变更，原计划日已保留，请在选项中核对。</div>}
    {dirty&&feedback}
    {prompt.asking&&<LeavePrompt cancel={prompt.cancel} disabled={!title||blocked||unavailable}
      discard={()=>{clear();prompt.finish()}} save={()=>{prompt.setAsking(false);submit()}}/>}
  </>
}
