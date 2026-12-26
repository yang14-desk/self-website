import {useLayoutEffect,useMemo,useRef,useState} from 'react'
import {ChevronDown,Search} from 'lucide-react'
import {taskViews} from '../../app/routes'
import {board,defaults,duplicate,views,type Filters,type Session,type View} from './board'
import {Editor,type EditorHandle,type Patch,type RecordRow,type Selection} from './Editor'
import {TaskQuick} from './TaskQuick'
import {TaskRow} from './TaskRow'
import {TaskFilters} from './TaskFilters'
import {toggleTask} from './toggle'
import type {Task} from './model'
import type {LeaveGuard,LeaveRef} from './LeavePrompt'
import type {Workflow} from './useWorkflow'
import './board.css'

type Props={flow:Workflow,view:View,session:Session,guard:LeaveRef}
export function TaskBoard({flow,view,session,guard}:Props) {
  const [filters,setFilters]=useState(session[view]??defaults)
  const [folded,fold]=useState<Record<string,boolean>>({'今日已完成':true})
  const [selection,select]=useState<Selection>()
  const [notice,notify]=useState<{id?:string}>()
  const [wide,setWide]=useState(false)
  const container=useRef<HTMLDivElement>(null)
  const editor=useRef<EditorHandle>(null)
  const quick=useRef<LeaveGuard>(null)
  const focusId=useRef('')
  const focusRequest=useRef(0)
  useLayoutEffect(()=>()=>cancelAnimationFrame(focusRequest.current),[])
  const {data,today,zone}=flow
  const list=useMemo(()=>board(data,view,today,zone,filters),[data,view,today,zone,filters])
  const history=view==='#/tasks/done'
  const docked=wide&&!!selection&&!selection.immediate
  useLayoutEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setWide(entry.contentRect.width>=900))
    observer.observe(container.current!)
    return ()=>observer.disconnect()
  },[])
  useLayoutEffect(()=>{
    guard.current=resume=>{
      if(editor.current){
        editor.current.leave(()=>setTimeout(resume))
        return true
      }
      return quick.current?.(resume)??false
    }
    return ()=>{guard.current=null}
  },[guard])
  function change(patch:Partial<Filters>) {
    session[view]={...filters,...patch}
    setFilters(session[view])
    notify(undefined)
  }
  function focusRow(id:string) {
    focusRequest.current=requestAnimationFrame(()=>{
      const root=container.current
      if(!root) return
      const row=Array.from(root.querySelectorAll<HTMLElement>('.board-row')).find(el=>el.dataset.id===id)
      const target=row?.querySelector<HTMLElement>('.record-title')??root.querySelector('h1')
      target?.focus()
    })
  }
  function close(success=false){
    select(undefined)
    if(!success) notify(undefined)
    const id=focusId.current
    if(id) focusRow(id)
    else focusRequest.current=requestAnimationFrame(()=>container.current?.querySelector<HTMLInputElement>('.board-add input')?.focus())
  }
  function synced(row:RecordRow|null){
    notify({id:row?.id})
  }
  function begin(next:Selection,origin=next.row.version?next.row.id:''){
    cancelAnimationFrame(focusRequest.current)
    focusId.current=origin
    notify(undefined)
    select({...next,afterSave:row=>{synced(row);next.afterSave?.(row)}})
  }
  function switchTo(run:(saved?:RecordRow|null)=>void) {
    if(editor.current) editor.current.leave(run)
    else run()
  }
  function open(next:Selection){
    if(selection?.row.id===next.row.id) {
      container.current?.querySelector<HTMLInputElement>('.board-editor input')?.focus()
      return
    }
    switchTo(()=>begin(next))
  }
  function patch(task:Task,fields:Patch,single?:boolean) {
    const {due_on,series_id}=task.fields
    if(selection?.row.id===task.id) {
      editor.current?.apply(fields,single)
      return
    }
    if(!series_id&&due_on&&fields.planned_on&&fields.planned_on>due_on&&
       !confirm('计划日晚于截止日 '+due_on+'，保留截止日并继续改期？')) return
    open(series_id?{row:task,patch:fields,single}:{row:{...task,fields:{...task.fields,...fields}},immediate:true})
  }
  function operate(task:Task,action:'copy'|'toggle'|'remove'){
    switchTo(saved=>{
      const t=saved?.table==='tasks'&&saved.id===task.id?saved:task
      if(action==='copy') begin({row:duplicate(t,data),copy:true},task.id)
      if(action==='toggle') toggleTask(t,flow,(row,immediate,action)=>begin({row,immediate,action}))
      if(action==='remove'){
        const series=t.fields.series_id&&!t.fields.completed_at
        if(confirm(series?'删除本次并停止重复？已完成的历史将保留。':'确认删除这条任务？'))
          begin({row:t,immediate:true,remove:true,action:t.fields.series_id?'delete':undefined})
      }
    })
  }
  const updated=data.tasks.find(t=>t.id===notice?.id)
  const hidden=updated&&!list.groups.some(g=>!folded[g.key]&&g.rows.some(t=>t.id===updated.id))
  const destination=updated?.fields.completed_at?'已完成':updated?.fields.planned_on===today||
    updated?.fields.due_on&&updated.fields.due_on<=today?'今日':updated?.fields.planned_on&&updated.fields.planned_on>today||
    updated?.fields.due_on&&updated.fields.due_on>today?'未来':'全部'
  const date=flow.now.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long',timeZone:zone})
  return <div className="task-board" ref={container}>
    <div className="board-heading">
      <h1 tabIndex={-1}>任务</h1>
      <span>{date}</span>
      <div className="daily" role="status">{list.total?'今日'+list.progress:list.progress}
        {!!list.total&&<progress max={list.total} value={list.count}/>}
      </div>
      <label className="board-search"><Search size={17}/>
        <input type="search" placeholder="搜索标题、备注或课题" aria-label="搜索任务" autoComplete="off"
          value={filters.query} onChange={e=>change({query:e.target.value})}/>
      </label>
    </div>
    <div className="views">{Object.entries({...taskViews,'#/deadlines':'截止日期'}).map(([hash,name])=>
      <a key={hash} href={hash} aria-current={view===hash?'page':undefined}>{name}</a>)}</div>
    <div className={'board-body'+(docked?' split':'')}>
      <section className="panel board-list" aria-label={views[view]}>
        {!history&&<TaskQuick flow={flow} ref={quick} view={view} project={filters.project}
          locked={!!selection&&!selection.row.version&&!selection.copy} open={open} synced={synced}/>}
        <TaskFilters data={data} history={history} value={filters} change={change}/>
        <div className="board-notice" aria-live="polite">
          {notice&&<>已同步{hidden&&<>
            ，任务已在「{destination}」列表中，当前未显示。<button onClick={()=>open({row:updated})}>查看任务</button>
          </>}</>}
        </div>
        {list.groups.map(({key,rows})=><div className="task-group" key={key}>
          <h3><button className={key.includes('逾期')?'late':''} aria-expanded={!folded[key]}
            onClick={()=>fold({...folded,[key]:!folded[key]})}>
            <ChevronDown size={16}/><span>{key}</span><small>{rows.length}</small>
          </button></h3>
          {!folded[key]&&rows.map(task=><TaskRow key={task.id} task={task} flow={flow}
            selected={selection?.row.id===task.id} open={()=>open({row:task})}
            toggle={()=>operate(task,'toggle')} remove={()=>operate(task,'remove')} copy={()=>operate(task,'copy')}
            change={(fields,single)=>patch(task,fields,single)}/>)}
        </div>)}
        {!list.groups.length&&<p className="board-empty">{list.empty?'暂无任务':'没有匹配的任务'}
          {!list.empty&&<button className="link" onClick={()=>change(defaults)}>清除全部条件</button>}</p>}
      </section>
      {selection&&<Editor key={selection.row.id+':'+!!selection.immediate} ref={editor}
        flow={flow} board docked={docked} selection={selection} close={close}/>}
    </div>
  </div>
}
