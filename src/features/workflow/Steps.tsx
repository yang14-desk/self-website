import {useRef} from 'react'
import {ArrowUp,ArrowDown,ListChecks,Plus,X} from 'lucide-react'
import type {Step} from './model'

export function StepCount({steps=[]}:{steps?:Step[]}) {
  if(!steps.length) return null
  const done=steps.filter(s=>s.completed_at).length
  return <span className="step-count" aria-label={'步骤已完成 '+done+' / '+steps.length}>
    <ListChecks size={15}/>{done} / {steps.length}
  </span>
}

export function Steps({steps=[],readonly,canFinish,finish,change}:{
  steps?:Step[],readonly:boolean,canFinish:boolean,finish:boolean,change:(steps:Step[],finish:boolean)=>void
}) {
  const group=useRef<HTMLDivElement>(null)
  if(readonly&&!steps.length) return null
  const done=steps.filter(s=>s.completed_at).length
  function add(){
    const blank=steps.findIndex(s=>!s.title.trim())
    if(blank<0) change([...steps,{id:crypto.randomUUID(),title:'',completed_at:null}],false)
    requestAnimationFrame(()=>group.current?.querySelectorAll<HTMLInputElement>('.step-title')[blank<0?steps.length:blank]?.focus())
  }
  function move(i:number,d:number){
    const next=steps.slice()
    next.splice(i+d,0,...next.splice(i,1))
    change(next,finish)
  }
  function check(i:number,checked:boolean){
    const next=steps.map((s,j)=>i===j?{...s,completed_at:checked?new Date().toISOString():null}:s)
    change(next,canFinish&&checked&&next.every(s=>s.completed_at)&&
      confirm('步骤已全部勾选。保存时也完成主任务吗？取消可保留主任务待办状态。'))
  }
  return <div className="steps span-all" ref={group}>
    <div className="step-head"><strong>步骤</strong><StepCount steps={steps}/>
      {!readonly&&<button type="button" onClick={add}><Plus size={15}/>添加步骤</button>}
    </div>
    {!!steps.length&&<progress aria-label="步骤进度" max={steps.length} value={done}/>}
    {steps.map((s,i)=><div key={s.id} className="step-line">
      <input aria-label={'勾选步骤 '+(i+1)} type="checkbox" checked={!!s.completed_at} onChange={e=>check(i,e.target.checked)}/>
      {readonly?<span>{s.title}</span>:<>
        <input className="step-title" aria-label={'步骤标题 '+(i+1)} placeholder="输入步骤，回车继续" required value={s.title}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();add()}}}
          onChange={e=>change(steps.map((v,j)=>i===j?{...v,title:e.target.value}:v),finish)}/>
        <button type="button" aria-label={'上移步骤 '+(i+1)} disabled={!i} onClick={()=>move(i,-1)}><ArrowUp size={15}/></button>
        <button type="button" aria-label={'下移步骤 '+(i+1)} disabled={i===steps.length-1} onClick={()=>move(i,1)}><ArrowDown size={15}/></button>
        <button type="button" aria-label={'删除步骤 '+(i+1)} onClick={()=>change(steps.filter(v=>v.id!==s.id),false)}><X size={15}/></button>
      </>}
    </div>)}
    {finish&&<div className="step-head" role="status">保存后将完成主任务<button type="button" onClick={()=>change(steps,false)}>保持待办</button></div>}
  </div>
}
