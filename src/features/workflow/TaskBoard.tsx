import {useLayoutEffect,useMemo,useRef,useState} from 'react'
import {BoardGroup,BoardLayout,BoardPanel} from './BoardLayout'
import {board,defaults,duplicate,views,type Filters,type Session,type View} from './board'
import {Editor,type EditorHandle,type Patch,type RecordRow,type Selection} from './Editor'
import {TaskQuick} from './TaskQuick'
import {TaskRow} from './TaskRow'
import {TaskFilters} from './TaskFilters'
import {ListChecks} from 'lucide-react'
import {TaskBatch,useTaskBatch} from './TaskBatch'
import {toggleTask} from './toggle'
import type {Task} from './model'
import type {LeaveGuard,LeaveRef} from './LeavePrompt'
import type {Workflow} from './useWorkflow'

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
  useLayoutEffect(()=>{
    const id=filters.project
    if(flow.loaded&&id&&id!=='none'&&!data.projects.some(p=>p.id===id)) change({project:''})
  },[flow.loaded,data.projects,filters.project])
  const list=useMemo(()=>board(data,view,today,zone,filters),[data,view,today,zone,filters])
  const visible=useMemo(()=>list.groups.flatMap(g=>folded[g.key]?[]:g.rows),[list,folded])
  const batch=useTaskBatch(flow,visible)
  const history=view==='#/tasks/done'
  const docked=wide&&!!selection&&!selection.immediate
  useLayoutEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setWide(entry.contentRect.width>=900))
    observer.observe(container.current!)
    return ()=>observer.disconnect()
  },[])
  useLayoutEffect(()=>{
    guard.current=resume=>{
      if(batch.busy) return true
      if(editor.current){
        editor.current.leave(()=>setTimeout(resume))
        return true
      }
      return quick.current?.(resume)??false
    }
    return ()=>{guard.current=null}
  },[guard,batch.busy])
  function change(patch:Partial<Filters>) {
    if(batch.busy) return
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
  function enterBatch(){
    switchTo(()=>{
      const start=()=>{notify(undefined);batch.choose([])}
      if(!quick.current?.(start)) start()
    })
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
  return <BoardLayout flow={flow} ref={container} view={view} progress={list}
    search={{query:filters.query,change:query=>change({query}),label:'搜索任务',placeholder:'搜索标题、备注或课题'}}>
    <div className={'board-body'+(docked?' split':'')}>
      <BoardPanel name={views[view]}>
        {!history&&!batch.active&&<TaskQuick flow={flow} ref={quick} view={view} project={filters.project}
          locked={!!selection&&!selection.row.version&&!selection.copy} open={open} synced={synced}/>}
        <TaskFilters data={data} history={history} value={filters} change={change}>
          {!batch.active&&<button className="batch-start" onClick={enterBatch}><ListChecks size={16}/>批量管理</button>}
        </TaskFilters>
        {batch.active&&<TaskBatch batch={batch}/>}
        <div className="board-notice" aria-live="polite">
          {notice&&<>已同步{hidden&&<>
            ，任务已在「{destination}」列表中，当前未显示。<button onClick={()=>open({row:updated})}>查看任务</button>
          </>}</>}
        </div>
        {list.groups.map(({key,rows})=><BoardGroup key={key} name={key} count={rows.length}
          collapsed={folded[key]} toggle={()=>!batch.busy&&fold({...folded,[key]:!folded[key]})}>
          {rows.map(task=><TaskRow key={task.id} task={task} flow={flow} batch={batch.row(task)}
            selected={selection?.row.id===task.id} open={()=>open({row:task})}
            toggle={()=>operate(task,'toggle')} remove={()=>operate(task,'remove')} copy={()=>operate(task,'copy')}
            change={(fields,single)=>patch(task,fields,single)}/>)}
        </BoardGroup>)}
        {!list.groups.length&&<p className="board-empty">{list.empty?'暂无任务':'没有匹配的任务'}
          {!list.empty&&<button className="link" onClick={()=>change(defaults)}>清除全部条件</button>}</p>}
      </BoardPanel>
      {selection&&<Editor key={selection.row.id+':'+!!selection.immediate} ref={editor}
        flow={flow} board docked={docked} selection={selection} close={close}/>}
    </div>
  </BoardLayout>
}
