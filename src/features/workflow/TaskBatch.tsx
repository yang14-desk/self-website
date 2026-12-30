import {useContext,useLayoutEffect,useRef,useState} from 'react'
import {CalendarDays,Check,Flag,RotateCcw,Trash2,X} from 'lucide-react'
import {firstDay,lastDay,moveDays} from './calendar'
import {DirtyContext} from './Draft'
import {priorities,type Task} from './model'
import {planBatch,runBatch,type BatchAction} from './batchActions'
import type {Workflow} from './useWorkflow'

export function useTaskBatch(flow:Workflow,visible:Task[]){
  const [picked,setPicked]=useState<Map<string,number>>()
  const [progress,report]=useState('')
  const [message,tell]=useState('')
  const lock=useRef(false)
  const mark=useContext(DirtyContext)
  const selected=picked?visible.filter(t=>picked.get(t.id)===t.version):[]
  const busy=!!progress
  // 过滤掉收起、筛掉或被其他设备修改的记录，重新展开时也不自动选中。
  useLayoutEffect(()=>{
    if(!busy&&picked&&selected.length!==picked.size)
      setPicked(new Map(selected.map(t=>[t.id,t.version])))
  },[visible,picked,busy])
  function choose(tasks?:Task[]){
    if(lock.current) return
    tell('')
    setPicked(tasks&&new Map(tasks.map(t=>[t.id,t.version])))
  }
  async function apply(op:BatchAction){
    if(!selected.length||lock.current) return
    const plan=planBatch(selected,op,flow)
    const total=plan.changes.length
    if(!total){tell(plan.message);return}
    if(!confirm(plan.message)) return
    lock.current=true
    const key=Symbol()
    mark(key,true)
    const update=(n:number)=>report('正在处理 '+n+' / '+total)
    update(0)
    try{
      const {done,issue}=await runBatch(plan,flow,update)
      if(flow.session.aborted) return
      const remaining=selected.filter(t=>!done.has(t.id))
      setPicked(new Map(remaining.map(t=>[t.id,t.version])))
      tell(issue?'已同步 '+done.size+' / '+total+' 项，操作已停止。'+issue:
        plan.label+'成功，共 '+done.size+' 项。'+(remaining.length?'跳过 '+remaining.length+' 项。':''))
    }finally{
      lock.current=false
      mark(key,false)
      report('')
    }
  }
  function row(task:Task){
    if(!picked) return
    const checked=picked.get(task.id)===task.version
    return {checked,busy,toggle:()=>choose(checked?selected.filter(t=>t.id!==task.id):[...selected,task])}
  }
  return {active:!!picked,busy,row,choose,apply,selected,visible,message:progress||message,today:flow.today}
}

export function TaskBatch({batch}:{batch:ReturnType<typeof useTaskBatch>}){
  const {busy,selected,visible,choose,apply,message,today}=batch
  const [dates,showDates]=useState(false)
  const [date,setDate]=useState(today)
  const all=useRef<HTMLInputElement>(null)
  const n=selected.length
  useLayoutEffect(()=>{
    if(all.current) all.current.indeterminate=n>0&&n<visible.length
  },[n,visible.length])
  const editable=selected.some(t=>!t.fields.series_id||!t.fields.completed_at)
  function plan(value:string|null){
    showDates(false)
    void apply({kind:'plan',value})
  }
  return <div className="batch-bar" role="group" aria-label="批量管理任务">
    <div className="batch-line">
      <label className="batch-all">
        <input ref={all} type="checkbox" disabled={busy||!visible.length} checked={!!n&&n===visible.length}
          onChange={e=>choose(e.target.checked?visible:[])}/>全选当前列表
      </label>
      <span className="batch-count" aria-live="polite">已选 {n} 项</span>
      <div className="batch-line batch-actions">
        <button disabled={busy||!selected.some(t=>!t.fields.completed_at)} onClick={()=>apply({kind:'complete'})}><Check/>完成</button>
        <button disabled={busy||!selected.some(t=>t.fields.completed_at)} onClick={()=>apply({kind:'restore'})}><RotateCcw/>恢复</button>
        <label className="batch-priority"><Flag/>
          <select aria-label="批量修改优先级" value="" disabled={busy||!editable}
            onChange={e=>apply({kind:'priority',value:e.target.value as Task['fields']['priority']})}>
            <option value="" disabled>优先级</option>
            {Object.entries(priorities).map(([key,label])=><option key={key} value={key}>{label}优先级</option>)}
          </select>
        </label>
        <button aria-expanded={dates&&editable} disabled={busy||!editable} onClick={()=>showDates(!dates)}><CalendarDays/>计划日</button>
        <button className="batch-delete" disabled={busy||!n} onClick={()=>apply({kind:'delete'})}><Trash2/>删除</button>
      </div>
      <button className="batch-exit" disabled={busy} onClick={()=>choose()}><X/>退出批量</button>
    </div>
    {dates&&editable&&<div className="batch-line batch-dates">
      <button onClick={()=>plan(today)}>今天</button>
      <button onClick={()=>plan(moveDays(today,1))}>明天</button>
      <button onClick={()=>plan(null)}>清空计划日</button>
      <input aria-label="批量计划日" type="date" min={firstDay} max={lastDay} value={date} onChange={e=>setDate(e.target.value)}/>
      <button disabled={!date||date<firstDay||date>lastDay} onClick={()=>plan(date)}>应用日期</button>
    </div>}
    <div role="status" className="batch-message">{message||(!editable&&n>0?'重复任务的历史记录只能恢复或删除。':'')}</div>
  </div>
}
