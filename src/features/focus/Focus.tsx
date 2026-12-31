import {useEffect,useRef,useState} from 'react'
import {ChevronRight,Pencil,Timer} from 'lucide-react'
import {DurationEditor} from './DurationEditor'
import {phaseNames,type DurationSettings} from './durations'
import {displayTime,elapsed,remaining,stopwatch} from './clock'
import {duration,type Day} from './history'
import {Modal} from '../bookmarks/Editor'
import {useFocus} from './useClock'
export {useFocus,type RoundCommit} from './useClock'

const primary={ready:'start',paused:'resume',running:'pause'} as const
const labels={ready:'开始',paused:'继续',running:'暂停'}

export function Focus({clock,compact=false,settings,retry,summary}:{
  summary?:{day?:Day,failed:boolean}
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
  const fraction=round.free?(left%3600000)/3600000:round.state==='ready'?1:left/round.duration
  const name=round.free?'自由计时':phaseNames[round.phase]
  const trigger=settings?<button ref={adjust} className="more adjust" onClick={edit} aria-haspopup="dialog"
    aria-label="调整时长" title="调整时长" disabled={settings.busy}>{compact?<Pencil/>:'调整时长'}</button>:loading
  const display=round.free?stopwatch(left):displayTime(left)
  const confirming=round.state==='paused'&&round.confirm
  const spent=elapsed(round,Date.now())
  const legacy=round.state!=='ready'&&round.phase==='focus'&&!round.id
  return <section className={'panel clock '+(compact?'compact':'')} aria-label="番茄钟">
    <div className="row"><h2><Timer/>{compact?name:'专注计时'}</h2>
      {compact?<a className="more" href="#/focus">专注页</a>:!round.free&&trigger}</div>
    {!compact&&round.phase==='focus'&&<div className="fc-toggle" role="group" aria-label="计时模式">
      <button aria-pressed={!round.free} disabled={round.state!=='ready'} onClick={()=>void act('pomodoro')}>番茄钟</button>
      <button aria-pressed={!!round.free} disabled={round.state!=='ready'} onClick={()=>void act('free')}>自由计时</button>
    </div>}
    <div className="clock-face" style={{background:'conic-gradient(var(--blue) '+fraction*100+'%, #e4ecf8 0)'}}>
      <div><strong role="timer" title={settings&&!round.free?'双击调整时长':undefined} onDoubleClick={round.free?undefined:edit}
        className={display.length>(round.free?8:6)?'long-time':undefined}>{display}</strong>{compact && !round.free && trigger}
      {!compact && <span>{round.state==='ready'?(round.phase==='rest'?'准备休息':'准备开始'):round.state==='paused'?'已暂停':name+'中'}</span>}</div>
    </div>
    <div className="row actions">
      <button className="primary" disabled={error} onClick={()=>void act(primary[round.state])}>{labels[round.state]}</button>
      <button disabled={round.state==='ready' && round.phase==='focus'} onClick={()=>void act('reset')}>
        {round.state==='ready' && round.phase==='rest'?'重置为专注':round.free?'结束':'重置'}</button>
    </div>
    {compact&&summary&&<a className="fc-home" href="#/focus">
      <span>{summary.day?<>今日 <b>{duration(summary.day.ms)}</b> · 完成 <b>{summary.day.count} 次</b>
        {summary.failed&&'（未同步）'}</>:summary.failed?'今日统计读取失败，前往重试':'正在读取今日专注…'}</span>
      <ChevronRight size={16}/>
    </a>}
    {error && <div role="alert">无法保存本机计时，请检查浏览器存储。<button onClick={()=>void act('check')}>重试</button></div>}
    {legacy&&<p>本轮沿用旧计时，下轮开始记录。</p>}
    {round.state==='paused'&&round.anomaly&&<p role="alert">设备时间异常，已暂停。请核对时间再继续。</p>}
    {clock.queue.length>0&&compact&&<span>专注记录待同步，请到专注页核对。</span>}
    {confirming&&<Modal title="结束本轮专注？" close={()=>void act('cancel')}>
      <p>已专注 {duration(spent,true)}。{round.free&&spent>=300000?'保存后计 1 次。':'保存后只累计时长，不增加完成次数。'}</p>
      <div className="row actions"><button className="danger" onClick={()=>void act('discard')}>放弃本轮</button>
        <button onClick={()=>void act('cancel')}>取消</button>
        <button className="primary" onClick={()=>void act('save')}>保存并结束</button></div>
    </Modal>}
    {!compact&&round.free&&<p>满 5 分钟计 1 次，暂停时间不计入。<br/>结束后手动保存，计时仅在此浏览器恢复。</p>}
    {!compact && minutes && !round.free && <p>专注 {durations.focus} 分钟 · 休息 {durations.rest} 分钟<br/>
        {round.state==='ready'?'双击调整时长。':'调整从下轮生效。'}计时仅在本机恢复。</p>}
    {status && <div className="clock-status" role="status">{status}</div>}
    {editing && settings && <DurationEditor settings={settings} round={round} close={saved=>{
      setEditing(false)
      if(saved)setStatus(round.state==='ready'?'已更新时长':'已保存，本轮进度不变')
    }}/>}
  </section>
}
