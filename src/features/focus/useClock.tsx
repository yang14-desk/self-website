import {updateLocal} from '../../app/device'
import {useCallback,useEffect,useState} from 'react'
import {X} from 'lucide-react'
import {phaseNames} from './durations'
import {advance,initial,record,type Action,type Durations,type Round} from './clock'
import type {Entry} from './history'

type Stored={owner:string,round:Round,queue:Entry[]}
export type RoundCommit=(before:Round,after:Round)=>void

export function useFocus(key:string,owner:string,minutes:Durations|undefined,signal:AbortSignal,onCommit?:RoundCommit){
  const [loaded,ready]=useState(false)
  const [round,setRound]=useState<Round>(initial)
  const [queue,setQueue]=useState<Entry[]>([])
  const [notice,notify]=useState('')
  const [error,fail]=useState(false)
  const update=useCallback(async(action:Action,ack?:string[])=>{
    if(signal.aborted)return
    try{
      let finished='',changed=false,previous:Round|undefined
      const stored=await updateLocal<Round|Stored>('timers',key,raw=>{
        const saved=raw&&'round' in raw?raw:undefined
        const valid=saved?.owner===owner
        const current=raw&&'phase' in raw?raw:valid?saved.round:initial
        const pending=valid?saved.queue:[]
        const now=Date.now()
        const next=advance(current,minutes??{focus:25,rest:5},action,now)
        const outgoing=ack?pending.filter(x=>!ack.includes(x.id)):[...pending]
        if(current.state==='running'&&current.phase!==next.phase)finished=phaseNames[current.phase]
        if(finished||(action==='save'&&current.state==='paused'&&current.confirm)){
          const entry=record(current,now,!!finished)
          if(entry)outgoing.push(entry)
        }
        if(next===current&&outgoing.length===pending.length&&(!saved||valid))return raw
        previous=current
        changed=true
        return {owner,round:next,queue:outgoing}
      },signal)
      if(signal.aborted)return
      const next=stored&&'round' in stored?stored.round:stored??initial
      if(changed){
        if(previous)onCommit?.(previous,next)
        if(finished)notify(finished+'结束了，下一轮请手动开始。')
        else if(action!=='check')notify('')
        const channel=new BroadcastChannel(key+':timer')
        channel.postMessage('check')
        channel.close()
      }else if(next.state!=='ready')notify('')
      setQueue(stored&&'queue' in stored?stored.queue:[])
      setRound(next)
      ready(true)
      fail(false)
    }catch(e){if(!signal.aborted)fail(true);if(ack)throw e}
  },[key,owner,minutes?.focus,minutes?.rest,signal,onCommit])
  const ack=useCallback((ids:string[])=>update('check',ids),[update])
  useEffect(()=>{
    const check=()=>void update('check')
    const channel=new BroadcastChannel(key+':timer')
    channel.onmessage=check
    check()
    window.addEventListener('focus',check)
    document.addEventListener('visibilitychange',check)
    return ()=>{
      channel.close()
      window.removeEventListener('focus',check)
      document.removeEventListener('visibilitychange',check)
    }
  },[key,update])
  useEffect(()=>{
    if(round.state!=='running'||error)return
    const delay=round.free?60000:Math.max(0,Math.min(60000,round.end-Date.now()))
    const timeout=window.setTimeout(()=>void update('check'),delay)
    return ()=>window.clearTimeout(timeout)
  },[round,update,error])
  const reminder=notice&&<div className="focus-alert" role="alert">{notice}
    <button onClick={()=>notify('')} aria-label="关闭计时提醒"><X size={18}/></button></div>
  return {round,minutes,act:update,reminder,error,loaded,queue,ack}
}
