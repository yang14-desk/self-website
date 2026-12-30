import type {Command} from './repeat'
import { useEffect, useRef, useState } from 'react'
import { empty, workDay, type Row } from './model'
import type { NotePatch, Repository } from './repository'

export function useWorkflow(repo:Repository,zone:string,session:AbortSignal,onCreate?:(row:Row,day:string)=>void) {
  const [data,setData]=useState(empty)
  const [status,setStatus]=useState<'loading'|'ready'|'failed'>('loading')
  const [loaded,setLoaded]=useState(false)
  const [completionCount,setCompletionCount]=useState(0)
  const [now,setNow]=useState(new Date())
  const reading=useRef<AbortController|null>(null)
  const writing=useRef(new Set<string>())
  const deferred=useRef(false)

  async function refresh() {
    if (session.aborted || document.hidden) return
    setNow(new Date())
    if (writing.current.size) { deferred.current=true; return }
    deferred.current=false
    reading.current?.abort()
    const request=new AbortController()
    reading.current=request
    const signal=AbortSignal.any([session,request.signal,AbortSignal.timeout(15000)])
    try {
      const snapshot=await repo.load(signal)
      signal.throwIfAborted()
      setData(snapshot)
      setLoaded(true)
      setStatus('ready')
    } catch {
      if (!request.signal.aborted && !session.aborted) setStatus('failed')
    } finally {
      if (reading.current===request) reading.current=null
    }
  }
  useEffect(()=>{
    const resume=()=>void refresh()
    resume()
    window.addEventListener('focus',resume)
    window.addEventListener('online',resume)
    document.addEventListener('visibilitychange',resume)
    const timer=window.setInterval(resume,20000)
    return ()=>{
      reading.current?.abort()
      window.removeEventListener('focus',resume)
      window.removeEventListener('online',resume)
      document.removeEventListener('visibilitychange',resume)
      window.clearInterval(timer)
    }
  },[repo,session])
  useEffect(()=>{
    const day=workDay(zone,now)
    const timer=window.setInterval(()=>{
      if (!document.hidden && workDay(zone)!==day) setNow(new Date())
    },1000)
    return ()=>window.clearInterval(timer)
  },[zone,now])

  async function save(row:Row,remove=false,command?:Command,patch?:NotePatch) {
    if (writing.current.has(row.id) || session.aborted) throw Error('暂时无法写入')
    writing.current.add(row.id)
    // 删除可能同时改变任务和便签版本，回执丢失时也需回读。
    if(row.table==='projects'&&remove) deferred.current=true
    if (reading.current) { reading.current.abort(); deferred.current=true }
    try {
      const signal=AbortSignal.any([session,AbortSignal.timeout(12000)])
      const result=await repo.write(row,remove,signal,command,patch)
      signal.throwIfAborted()
      if(!remove && !row.version && result.status==='saved')onCreate?.(result.row,workDay(zone))
      if(result.status==='saved' && result.row.table==='tasks' && result.row.fields.completed_at &&
        !data.tasks.find(task=>task.id===row.id)?.fields.completed_at) {
        setCompletionCount(n=>n+1)
      }
      setData(previous=>{
        const rows:Row[]=previous[row.table].filter(r=>r.id!==row.id&&r.id!==result.removed&&r.id!==result.added?.id)
        if (result.row) rows.unshift(result.row)
        if (result.added) rows.unshift(result.added)
        return {...previous,[row.table]:rows}
      })
      if(command && (result.status==='conflict'||result.status==='missing')) deferred.current=true
      return result
    } finally {
      writing.current.delete(row.id)
      if (deferred.current && !writing.current.size) void refresh()
    }
  }
  return {data,status,loaded,completionCount,session,refresh,save,today:workDay(zone,now),zone,now}
}
export type Workflow=ReturnType<typeof useWorkflow>
