import { useLayoutEffect,useRef,useState,type RefObject } from 'react'
import type { Row } from './model'

export type LeaveGuard=(resume:()=>void)=>boolean
export type LeaveRef=RefObject<LeaveGuard|null>

export function useLeavePrompt<T extends Row>() {
  const [asking,setAsking]=useState(false)
  const next=useRef<((saved?:T|null)=>void)|null>(null)
  function ask(resume:(saved?:T|null)=>void) {
    next.current=resume
    setAsking(true)
  }
  function cancel() {
    setAsking(false)
    next.current=null
  }
  function finish(saved?:T|null) {
    const resume=next.current
    cancel()
    resume?.(saved)
    return !!resume
  }
  return {asking,ask,cancel,finish,setAsking}
}

export function LeavePrompt({save,discard,cancel,disabled}:{save:()=>void,discard:()=>void,cancel:()=>void,disabled:boolean}) {
  const ref=useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{ref.current?.showModal()},[])
  return <dialog className="editor leave-prompt" ref={ref} aria-label="未保存的任务" onCancel={cancel}>
    <h2>要保存任务修改吗？</h2>
    <div className="row actions">
      <button className="danger" onClick={discard}>放弃修改</button>
      <button autoFocus onClick={cancel}>继续编辑</button>
      <button className="primary" disabled={disabled} onClick={save}>保存并继续</button>
    </div>
  </dialog>
}
