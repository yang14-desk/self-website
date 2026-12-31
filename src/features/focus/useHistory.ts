import {useCallback,useEffect,useRef,useState} from 'react'
import type {History,Entry} from './history'
import type {FocusRepo} from './repository'

export function useHistory(repo:FocusRepo,signal:AbortSignal,queue:Entry[],ack:(ids:string[])=>Promise<void>,visible:boolean,key:string){
  const [book,setBook]=useState<History>()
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
      const latest=await repo.load(signal)
      if(signal.aborted)return
      setBook(latest)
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
    if(!visible&&!pending)return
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
  },[key,visible,pending,refresh])
  async function remove(id:string){
    await repo.remove(id,signal)
    if(signal.aborted)return
    setBook(old=>old&&{...old,rows:old.rows.filter(r=>r.id!==id)})
    const channel=new BroadcastChannel(key+':history')
    channel.postMessage('delete')
    channel.close()
    await refresh()
  }
  return {book,failed,saving,refresh,remove,demo:repo.demo}
}
