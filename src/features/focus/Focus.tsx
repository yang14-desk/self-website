import { updateLocal } from '../../app/device'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Pencil, Timer, X } from 'lucide-react'
import { DurationEditor } from './DurationEditor'
import { phaseNames, type DurationSettings } from './durations'
import { advance, displayTime, initial, remaining, type Action, type Durations, type Round } from './clock'

const primary={ready:'start',paused:'resume',running:'pause'} as const
const labels={ready:'开始',paused:'继续',running:'暂停'}

export type RoundCommit=(before:Round,after:Round)=>void
export function useFocus(scope:string, minutes:Durations|undefined, signal:AbortSignal, onCommit?:RoundCommit) {
  const key=scope
  const [loaded,ready]=useState(false)
  const [round,setRound]=useState<Round>(initial)
  const [notice,notify]=useState('')
  const [error,fail]=useState(false)
  const act=useCallback(async (action:Action)=>{
    if (signal.aborted) return
    try {
      let finished='',changed=false,previous:Round|undefined
      const next=await updateLocal<Round>('timers',key,stored=>{
        const current=stored??initial
        const result=advance(current,minutes??{focus:25,rest:5},action,Date.now())
        if (current===result) return stored
        previous=current
        changed=true
        if (current.state==='running' && current.phase!==result.phase) finished=phaseNames[current.phase]
        return result===initial?undefined:result
      },signal)
      if (signal.aborted) return
      if (changed) {
        if(previous&&next)onCommit?.(previous,next)
        notify(finished?finished+'结束了，下一轮请手动开始。':'')
        const channel=new BroadcastChannel(key+':timer')
        channel.postMessage('check')
        channel.close()
      } else if (next?.state!=='ready') notify('')
      setRound(next??initial)
      ready(true)
      fail(false)
    } catch { if (!signal.aborted) fail(true) }
  },[key,minutes?.focus,minutes?.rest,signal,onCommit])
  useEffect(()=>{
    const check=()=>void act('check')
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
  },[key,act])
  useEffect(()=>{
    if (round.state!=='running' || error) return
    const timeout=window.setTimeout(()=>void act('check'),Math.max(0,Math.min(60000,round.end-Date.now())))
    return ()=>window.clearTimeout(timeout)
  },[round,act,error])
  const reminder=notice && <div className="focus-alert" role="alert">{notice}
    <button onClick={()=>notify('')} aria-label="关闭计时提醒"><X size={18}/></button></div>
  return {round,minutes,act,reminder,error,loaded}
}

export function Focus({clock,compact=false,settings,retry}:{
  clock:ReturnType<typeof useFocus>,compact?:boolean,settings?:DurationSettings,retry?:()=>void
}) {
  const {round,minutes,act,error}=clock
  const adjust=useRef<HTMLButtonElement>(null)
  const [editing,setEditing]=useState(false)
  const [status,setStatus]=useState('')
  function edit() {
    if(!settings || settings.busy)return
    setStatus('')
    adjust.current?.focus({preventScroll:true})
    setEditing(true)
  }
  useEffect(()=>{
    if(!status)return
    const timeout=window.setTimeout(()=>setStatus(''),3000)
    return ()=>window.clearTimeout(timeout)
  },[status])
  const [,draw]=useState(0)
  useEffect(()=>{
    if(round.state!=='running') return
    const tick=()=>draw(n=>n+1)
    const interval=window.setInterval(tick,500)
    document.addEventListener('visibilitychange',tick)
    return ()=>{ window.clearInterval(interval); document.removeEventListener('visibilitychange',tick) }
  },[round.state])
  if (!clock.loaded && !error) return <p>正在恢复计时…</p>
  const loading=retry?<button className="link" onClick={retry}>重试读取计时偏好</button>:'正在读取计时偏好…'
  if (!minutes && round.state==='ready') return <p>{loading}</p>
  const durations=minutes??{focus:25,rest:5}
  const left=remaining(round,durations,Date.now())
  const fraction=round.state==='ready'?1:left/round.duration
  const name=phaseNames[round.phase]
  const trigger=settings?<button ref={adjust} className="more adjust" onClick={edit} aria-haspopup="dialog"
    aria-label="调整时长" title="调整时长" disabled={settings.busy}>{compact?<Pencil/>:'调整时长'}</button>:loading
  const display=displayTime(left)
  return <section className={'panel clock '+(compact?'compact':'')} aria-label="番茄钟">
    <div className="row"><h2><Timer/>{name}</h2>
      {compact?<a className="more" href="#/focus">专注页</a>:trigger}</div>
    <div className="clock-face" style={{background:'conic-gradient(var(--blue) '+fraction*100+'%, #e4ecf8 0)'}}>
      <div><strong role="timer" title={settings?'双击调整时长':undefined} onDoubleClick={edit}
        className={display.length>6?'long-time':undefined}>{display}</strong>{compact && trigger}
      {!compact && <span>{round.state==='ready'?'准备开始':round.state==='paused'?'已暂停':name+'中'}</span>}</div>
    </div>
    <div className="row actions">
      <button className="primary" disabled={error} onClick={()=>void act(primary[round.state])}>{labels[round.state]}</button>
      <button disabled={round.state==='ready' && round.phase==='focus'} onClick={()=>void act('reset')}>
        {round.state==='ready' && round.phase==='rest'?'重置为专注':'重置'}</button>
    </div>
    {error && <div role="alert">无法保存本机计时，请检查浏览器存储。<button onClick={()=>void act('check')}>重试</button></div>}
    {!compact && minutes && <p>专注 {durations.focus} 分钟 · 休息 {durations.rest} 分钟<br/>
      {round.state==='ready'?'双击时间可调整时长。':'时长调整从下轮或重置后生效。'}计时仅在此浏览器恢复。</p>}
    {status && <div className="clock-status" role="status">{status}</div>}
    {editing && settings && <DurationEditor settings={settings} round={round} close={saved=>{
      setEditing(false)
      if(saved)setStatus(round.state==='ready'?'已更新时长':'已保存，本轮进度不变')
    }}/>}
  </section>
}
