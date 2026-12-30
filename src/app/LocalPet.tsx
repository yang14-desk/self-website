import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { actions, currentAction, gestureFor, hasBeam, originalMotion, resolveClip, responseDuration, type Phase, type Action, type Profile } from './pet/model'
import { usePetPress } from './pet/usePetPress'
import { Hyperbeam } from './pet/Hyperbeam'
import { BeamCast } from './pet/BeamCast'
import { PetMedia } from './pet/Media'
import { OrbStrip, type useOrbRack } from './pet/OrbRack'
import { orbLayout } from './pet/orbs'
import './localPet.css'

type Props={profile:Profile,phase:Phase,completed:number,rack?:ReturnType<typeof useOrbRack>['change']}

export function LocalPet({profile,phase,completed,rack}:Props) {
  const slot=useRef<HTMLDivElement>(null)
  const [{width,height},setRoom]=useState({width:0,height:0})
  const [visible,setVisible]=useState(!document.hidden)
  const [playing,setPlaying]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setRoom(entry.contentRect))
    observer.observe(slot.current!)
    const visibility=()=>setVisible(!document.hidden)
    document.addEventListener('visibilitychange',visibility)
    return ()=>{observer.disconnect();document.removeEventListener('visibilitychange',visibility)}
  },[])
  const room=height>=76
  // 借用侧栏两边的部分内边距，保留 4px 安全距离，不改变角色的定位区域。
  const bleed=10
  const arc=rack&&orbLayout(rack.next.slots,width+2*bleed,height,profile.size)
  return <div ref={slot} className="local-pet" style={{'--actor-height':arc?arc.actor+'px':undefined} as React.CSSProperties}>
    {rack&&arc&&room&&visible&&<div className="orb-dock" style={{insetInline:-bleed}}>
      <OrbStrip key={rack.next.slots} change={rack} arc={arc} still={!playing}/>
    </div>}
    {room && visible && <Companion profile={profile} phase={phase} completed={completed}
      playing={playing} toggle={()=>setPlaying(v=>!v)}/>}
  </div>
}

function Companion({profile,phase,completed,playing,toggle}:Props & {playing:boolean,toggle:()=>void}) {
  const [gesture,setGesture]=useState<{action:Action,id:number}|null>(null)
  const [hover,setHover]=useState(false)
  const [resting,setRest]=useState(false)
  const [hour,setHour]=useState(()=>new Date().getHours())
  const [activity,wake]=useState(0)
  const clicks=useRef({count:0,timer:0})
  const previous=useRef(completed)
  const enabled=playing && profile.interact && !(profile.sync && phase)
  const {pulse,aim,handlers}=usePetPress(enabled,responseDuration(profile,'beam'),react,()=>{
    clearTimeout(clicks.current.timer)
    clicks.current.count=0
    setGesture(null)
    active()
  })
  const pose=pulse && (pulse.released===undefined?'idle':'cast')
  const customShot=pulse?.released!==undefined && profile.clips.beam
  const action=currentAction(profile,phase,pose??gesture?.action??null,hover,resting,hour)
  const clip=resolveClip(profile,action)
  const original=originalMotion(profile,action)
  const pauseLabel=playing?'鸡煲 · 切换到静态':'鸡煲 · 播放待机动画'

  useEffect(()=>{
    if(!enabled) {
      setGesture(null);setHover(false);setRest(false)
      return
    }
    const timer=window.setTimeout(()=>setRest(true),120000)
    const clock=window.setInterval(()=>setHour(new Date().getHours()),60000)
    return ()=>{clearTimeout(timer);clearInterval(clock)}
  },[activity,enabled])
  useEffect(()=>()=>{
    clearTimeout(clicks.current.timer)
    clicks.current.count=0
  },[enabled])
  useEffect(()=>{
    if (previous.current!==completed && enabled) {
      setRest(false);wake(n=>n+1)
      setGesture({action:'cast',id:performance.now()})
    }
    previous.current=completed
  },[completed,enabled])
  useEffect(()=>{
    if(!gesture)return
    const timer=window.setTimeout(()=>setGesture(null),responseDuration(profile,gesture.action))
    return ()=>clearTimeout(timer)
  },[gesture,profile])

  function active(){
    setRest(false)
    wake(n=>n+1)
  }
  function react(){
    if(!enabled)return
    active()
    const series=clicks.current
    clearTimeout(series.timer)
    series.count++
    const fire=()=>{
      setGesture({action:gestureFor(series.count),id:performance.now()})
      series.count=0
    }
    if(series.count>=3)fire()
    else series.timer=window.setTimeout(fire,300)
  }
  const feedback=enabled && !pulse && !original && !profile.clips[action] ? action : ''
  if(!original && !clip)return null
  return <>
    {pulse && !customShot && <Hyperbeam pulse={pulse} aim={aim}/>}
    <button type="button" className="pet-actor" data-action={playing?action:'still'}
      data-beam={pulse?(pulse.released===undefined?'charging':'firing'):undefined}
      style={{height:'var(--actor-height, min(calc(100% - 8px), '+profile.size*280/265+'px))'}}
      aria-label="触发桌宠动作" aria-disabled={!enabled}
      aria-description={hasBeam && enabled?'长按或按住空格蓄力，松开发射超能光束，按 Esc 取消':undefined}
      title={pulse?undefined:!playing?'已切换到静态':enabled?'单击攻击 · 双击施法 · 三击受击 · 直接拖动'+(hasBeam?' · 长按蓄力，松开发射':''):actions[action][0]}
      onPointerEnter={e=>{if(enabled && e.pointerType==='mouse'){setHover(true);active()}}}
      onPointerLeave={()=>setHover(false)}
      {...handlers}>
      <span key={gesture?.id??0} data-response={feedback}>
        {customShot ? <PetMedia clip={customShot}/>
          : pulse && original && originalMotion(profile,'cast')
          ? <BeamCast key={pulse.start} pulse={pulse}/>
          : <PetMedia clip={clip} still={!playing} motion={original?action:undefined}/>}
      </span>
    </button>
    <button type="button" className="pet-play" onClick={toggle} aria-label={pauseLabel} title={pauseLabel}>
      {playing?<Pause size={14}/>:<Play size={14}/>}
    </button>
  </>
}
