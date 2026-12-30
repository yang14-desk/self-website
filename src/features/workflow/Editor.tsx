import { useEffect, useRef, useState, useImperativeHandle, type Ref } from 'react'
import {Steps} from './Steps'
import {ProjectFields} from './Projects'
import { X } from 'lucide-react'
import { weekday } from './calendar'
import { TaskOptions,changeDates,noteLimit } from './TaskOptions'
import { base,following,problem,type Action } from './repeat'
import { priorities,type Row,type Task } from './model'
import { useDraft } from './Draft'
import { LeavePrompt, useLeavePrompt } from './LeavePrompt'
import type { Workflow } from './useWorkflow'

export type RecordRow=Row<'tasks'|'events'|'projects'>
export type Patch=Partial<Task['fields']>
export type Selection={row:RecordRow,immediate?:boolean,action?:Action,afterSave?:(row:RecordRow|null)=>void,
  quickToday?:string,remove?:boolean,patch?:Patch,single?:boolean,copy?:boolean}
export type EditorHandle={
  leave:(resume:(saved?:RecordRow|null)=>void)=>void
  apply:(patch:Patch,single?:boolean)=>void
}
export const names={tasks:'任务',events:'事件',projects:'课题'}

export function Editor({flow,selection,close,ref,board=false,docked=false}:{
  flow:Workflow,selection:Selection,close:(success?:boolean)=>void,ref?:Ref<EditorHandle>,board?:boolean,docked?:boolean
}) {
  const prompt=useLeavePrompt<RecordRow>()
  const {draft,edit,replace,phase,save,issue,saving,dirty,feedback}=useDraft(flow,()=>selection.row,row=>{
    selection.afterSave?.(row)
    close(true)
    prompt.finish(row)
  },()=>close())
  const [opened]=useState(flow.today)
  const dialog=useRef<HTMLDialogElement>(null)
  const name=names[draft.table]
  const task=draft.table==='tasks'?draft:undefined
  const original=flow.data.tasks.find(t=>t.id===task?.id)??task
  const [single,setSingle]=useState(!!task?.fields.carry)
  const one=!!task?.fields.series_id&&single
  const history=!!(task?.fields.series_id&&task.fields.completed_at&&!selection.immediate)
  const series=!!task?.fields.series_id&&!history&&!selection.immediate
  const [finishing,setFinishing]=useState<Task>()
  const finish=!!task&&finishing?.id===task.id&&finishing.version===task.version&&!!task.fields.steps?.length&&task.fields.steps.every(s=>s.completed_at)
  const project=task&&flow.data.projects.find(p=>p.id===task.fields.project_id)
  const inactive=task?.fields.project_id&&(!project||project.fields.archived_at&&
    task.fields.project_id!==flow.data.tasks.find(t=>t.id===task.id)?.fields.project_id)
  const valid=draft.table==='projects'?draft.fields.name.trim():draft.fields.title.trim() &&
    (draft.table==='tasks'?!inactive&&(draft.fields.note?.length??0)<=noteLimit&&!problem(draft.fields)&&!draft.fields.steps?.some(s=>!s.title.trim()):draft.fields.due_on)
  const instant=selection.immediate&&(!!selection.action||!!selection.remove)&&draft.id===selection.row.id
  const visible=!selection.immediate || !['clean','saving'].includes(phase) || issue
  function apply(patch:Patch,scope=one) {
    if(!task||saving||issue||history) return
    let fields=task.fields
    if(scope!==one&&original){
      setSingle(scope)
      if(scope) fields={...fields,repeat_rule:original.fields.repeat_rule,occurrence_on:original.fields.occurrence_on}
      else if(fields.repeat_rule) {
        const {repeat_rule:rule}=fields
        const anchor=base(fields)??''
        const days=rule.days.length===1&&anchor?[weekday(anchor)]:rule.days
        fields={...fields,repeat_rule:{...rule,anchor,days},occurrence_on:anchor,carry:null}
      }
    }
    edit({...fields,...changeDates(fields,patch,scope)})
  }
  useEffect(()=>{
    if(selection.immediate) void save(selection.remove,undefined,selection.action)
    else if(selection.patch) apply(selection.patch,selection.single)
    else if(selection.copy) replace(selection.row,true)
  },[])
  useEffect(()=>{
    const el=dialog.current!
    if(!visible) return
    if(docked) el.show()
    else el.showModal()
    el.querySelector<HTMLInputElement>('fieldset input')?.focus({preventScroll:true})
    return ()=>el.close()
  },[visible,docked])
  useEffect(()=>{
    if(phase==='failed'||issue) prompt.cancel()
  },[phase,issue])
  function leave(resume:(saved?:RecordRow|null)=>void) {
    if(saving||prompt.asking) return
    if(!dirty) {close();resume();return}
    prompt.ask(resume)
  }
  useImperativeHandle(ref,()=>({leave,apply}))
  function cancel() {
    if(board) leave(()=>{})
    else if (!saving && (!dirty || confirm('放弃尚未保存的修改？'))) close()
  }
  return <>
  {board&&!visible&&<div role="status" className="board-busy">保存中…</div>}
  <dialog ref={dialog} onKeyDown={e=>{
    if(docked&&e.key==='Escape'&&!prompt.asking&&!e.defaultPrevented) {e.preventDefault();cancel()}
  }} className={'editor'+(board?' board-editor':'')+(docked?' docked':'')+(task?' task-editor':'')+(task?.fields.repeat_rule&&!history?' with-rule':'')} aria-label={name+'详情'} onCancel={e=>{e.preventDefault();cancel()}}>
    <div className="row"><h2>{selection.copy?'复制':draft.version?'编辑':'新建'}{name}</h2>
      <button onClick={cancel} disabled={saving} aria-label="关闭"><X size={19}/></button></div>
    {board&&opened!==flow.today&&<p className="rule-error">工作日已变更，已保留输入，请核对日期。</p>}
    <form className="edit-fields" id="record" onInvalid={prompt.cancel} onSubmit={e=>{
      e.preventDefault()
      if (!valid || issue || history || instant) return
      if(selection.quickToday&&selection.quickToday!==flow.today&&task?.fields.planned_on===selection.quickToday&&
        !confirm('工作日已变更。仍保存到 '+selection.quickToday+'？')) return
      if(series&&!task?.fields.repeat_rule&&!confirm('停止重复并保留本次任务？')) return prompt.cancel()
      const value=draft.table==='projects'?{name:draft.fields.name.trim(),description:draft.fields.description?.trim()||null}:
        {title:draft.fields.title.trim(),...(task?.fields.steps?{steps:task.fields.steps.map(s=>({...s,title:s.title.trim()}))}:{})}
      void save(false,{...draft,fields:{...draft.fields,...value}} as RecordRow,one?'one':undefined,finish)
    }}>
      <fieldset disabled={saving||history||instant}>
        {draft.table==='projects'?<ProjectFields fields={draft.fields} edit={edit}/>:
          <label>{name}标题<input autoFocus value={draft.fields.title} onChange={e=>edit({title:e.target.value})}/></label>}
        {draft.table==='tasks' && <>
          {series&&<label className="span-all">修改范围
            <select value={one?'one':'all'} onChange={e=>apply({},e.target.value==='one')}>
              <option value="all">本次及以后</option><option value="one">仅本次</option>
            </select>
          </label>}
          <label>计划日<input type="date" value={draft.fields.planned_on??''} onChange={e=>edit(changeDates(draft.fields,{planned_on:e.target.value||null},one))}/></label>
          <label>截止日<input type="date" value={draft.fields.due_on??''} onChange={e=>edit(changeDates(draft.fields,{due_on:e.target.value||null},one))}/></label>
          {!draft.fields.repeat_rule&&draft.fields.due_on&&draft.fields.planned_on&&draft.fields.planned_on>draft.fields.due_on&&
            <p className="span-all rule-error" role="alert">计划日晚于截止日，截止日仍为 {draft.fields.due_on}。</p>}
          <label>课题<select value={draft.fields.project_id??''} onChange={e=>edit({project_id:e.target.value||null})}>
            <option value="">无课题</option>
            {draft.fields.project_id&&!project&&<option disabled value={draft.fields.project_id}>课题已删除</option>}
            {flow.data.projects.filter(p=>!p.fields.archived_at || p.id===draft.fields.project_id)
              .map(p=><option key={p.id} value={p.id}>{p.fields.name}{p.fields.archived_at?'（已归档）':''}</option>)}
          </select></label>
          <label>优先级<select value={draft.fields.priority} onChange={e=>edit({priority:e.target.value as Task['fields']['priority']})}>
            {Object.entries(priorities).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </select></label>
          {inactive&&<p className="span-all rule-error">{project?'课题已归档':'课题已删除'}，请重新选择课题。</p>}
          <Steps steps={draft.fields.steps} readonly={history||!!instant} canFinish={!draft.fields.completed_at} finish={finish}
            change={(steps,complete)=>{edit({steps});setFinishing(complete?draft:undefined)}}/>
          <TaskOptions key={draft.id+':'+draft.version} fields={draft.fields} today={flow.today} edit={edit}
            original={original!.fields} one={one} history={history}/>
        </>}
        {draft.table==='events' && <label>截止日<input required type="date" value={draft.fields.due_on}
          onChange={e=>edit({due_on:e.target.value})}/></label>}
      </fieldset>
    </form>
    {board&&selection.immediate?<p>{selection.remove?'删除任务':'更新任务'}</p>:selection.immediate && <p>本页操作为{selection.row.table==='projects'?'归档课题':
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
    {prompt.asking&&<LeavePrompt cancel={prompt.cancel} disabled={!!(saving||issue||!valid||instant||history)}
      discard={()=>{close();prompt.finish()}} save={()=>{
        prompt.setAsking(false)
        dialog.current?.querySelector('form')?.requestSubmit()
      }}/>}
  </dialog>
  </>
}
