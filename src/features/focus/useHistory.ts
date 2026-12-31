import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {aggregate,dayWindow,emptyDay,type History,type Entry} from './history'
import type {FocusRepo} from './repository'

export function useHistory(repo:FocusRepo,signal:AbortSignal,queue:Entry[],ack:(ids:string[])=>Promise<void>,
  route:string,key:string,today:string,zone?:string){
  const full=route==='#/focus'
  const visible=full||route==='#/'
  const range=useMemo(()=>!full&&zone?dayWindow(today,zone):undefined,[full,zone,today])
  const requested=useRef(range)
  requested.current=range
  const [snapshot,setSnapshot]=useState<{range:typeof range,book:History}>()
  const book=snapshot?.range===range?snapshot?.book:undefined
  const days=useMemo(()=>{
    if(!book||!zone||!visible)return
    const rows=new Map(book.rows.map(row=>[row.id,row]))
    for(const item of queue)rows.set(item.id,item)
    return aggregate([...rows.values()],zone)
  },[book,zone,queue,visible])
  const [failed,fail]=useState(false)
  const [saving,setSaving]=useState(false)
  const busy=useRef(false),again=useRef(false)
  const waiting=useRef(queue)
  waiting.current=queue
  const refresh=useCallback(async()=>{
    if(signal.aborted)return
    if(busy.current){again.current=true;return}
    busy.current=true
    const batch=waiting.current
    try{
      if(batch.length)setSaving(true)
      for(const item of batch)await repo.save(item,signal)
      const scope=requested.current
      const latest=await repo.load(signal,scope)
      if(signal.aborted)return
      setSnapshot({range:scope,book:latest})
      if(batch.length)await ack(batch.map(x=>x.id))
      fail(false)
    }catch{if(!signal.aborted)fail(true)}
    finally{
      busy.current=false
      if(!signal.aborted){
        setSaving(false)
        if(again.current){again.current=false;void refresh()}
      }
    }
  },[signal,repo,ack])
  const pending=queue.map(x=>x.id).join(',')
  useEffect(()=>{
    if(!zone||(!visible&&!pending))return
    const run=()=>{if(!document.hidden)void refresh()}
    void refresh()
    const timer=setInterval(run,20000)
    const channel=new BroadcastChannel(key+':history')
    channel.onmessage=run
    window.addEventListener('focus',run)
    document.addEventListener('visibilitychange',run)
    return ()=>{
      channel.close()
      clearInterval(timer)
      window.removeEventListener('focus',run)
      document.removeEventListener('visibilitychange',run)
    }
  },[key,visible,pending,refresh,range,zone])
  async function remove(id:string){
    await repo.remove(id,signal)
    if(signal.aborted)return
    setSnapshot(old=>old&&{...old,book:{...old.book,rows:old.book.rows.filter(r=>r.id!==id)}})
    const channel=new BroadcastChannel(key+':history')
    channel.postMessage('delete')
    channel.close()
    await refresh()
  }
  return {book,days,day:days&&(days.get(today)??emptyDay()),failed,saving,refresh,remove,demo:repo.demo}
}
