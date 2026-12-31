import {total,type Entry,type Span} from './history'
export type Durations = {focus:number, rest:number}
type Phase = keyof Durations
type Tracking={free?:boolean,id?:string,spans?:Span[],since?:number}
export type Round = Tracking & (
  | {phase:Phase, state:'ready'}
  | {phase:Phase, state:'running', end:number, duration:number}
  | {phase:Phase, state:'paused', left:number, duration:number, confirm?:'running'|'paused', anomaly?:boolean}
)
export const initial:Round={phase:'focus',state:'ready'}
export type Action='start'|'pause'|'resume'|'reset'|'check'|'free'|'pomodoro'|'finish'|'cancel'|'save'|'discard'
export function remaining(round:Round, minutes:Durations, now:number) {
  switch(round.state) {
    case 'ready': return round.free?0:minutes[round.phase]*60000
    case 'paused': return round.left
    case 'running': return round.free?total(round.spans??[])+Math.max(0,now-round.since!):Math.max(0, Math.min(round.duration, round.end-now))
  }
}
export function elapsed(r:Round,now:number){
  if(r.state==='ready')return 0
  const value=remaining(r,{focus:0,rest:0},now)
  return r.free?value:r.duration-value
}
function intervals(r:Round,now:number):Span[]{
  const spans=r.spans??[]
  if(r.state!=='running'||r.since===undefined)return spans
  const end=r.free?now:Math.min(r.end,now)
  return end>r.since?[...spans,[r.since,end]]:spans
}
export function record(r:Round,now:number,complete=false):Entry|undefined{
  if(r.state==='ready'||r.phase==='rest'||!r.id)return
  const spans=intervals(r,now)
  if(!spans.length)return
  return {id:r.id,mode:r.free?'free':'pomodoro',planned:r.duration,spans,reason:r.free?'manual':complete?'complete':'early'}
}
export function advance(round:Round, minutes:Durations, action:Action, now:number):Round {
  const {phase,state}=round
  const left=remaining(round,minutes,now)
  const ready:Round=round.free?{...initial,free:true}:initial
  if(state==='running' && round.since!==undefined && now<round.since)
    return {...round,state:'paused',left:round.free?total(round.spans??[]):round.end-round.since,anomaly:true}
  if(state==='running' && !round.free && !left)return {state:'ready',phase:phase==='focus'?'rest':'focus'}
  if(state==='ready'){
    if(action==='reset')return ready
    if(phase==='focus'&&(action==='free'||action==='pomodoro'))return action==='free'?{...initial,free:true}:initial
    if(action==='start')return {phase,state:'running',end:now+left,duration:left,
      ...(phase==='focus'?{free:round.free,id:crypto.randomUUID(),spans:[],since:now}:{})}
    return round
  }
  if(state==='paused'&&round.confirm){
    if(action==='save'||action==='discard')return ready
    if(action!=='cancel')return round
    if(round.confirm==='paused')return {...round,confirm:undefined}
    action='resume'
  }
  if(action==='reset'||action==='finish'){
    if(phase==='rest')return {state:'ready',phase}
    if(!round.id||!elapsed(round,now))return ready
    return {...round,state:'paused',left,duration:round.duration,spans:intervals(round,now),confirm:state}
  }
  if(action==='pause'&&state==='running')return {...round,state:'paused',left,spans:intervals(round,now)}
  if(action==='resume'&&state==='paused'){
    if(now<(round.spans?.at(-1)?.[1]??0))return {...round,anomaly:true,confirm:undefined}
    return {phase,state:'running',end:now+left,duration:round.duration,
      ...(round.id?{since:now,spans:round.spans,id:round.id,free:round.free}:{})}
  }
  return round
}
export function displayTime(ms:number) {
  const seconds=Math.ceil(ms/1000)
  return [Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}
export function stopwatch(ms:number){
  const seconds=Math.floor(ms/1000)
  return [...(seconds>=3600?[Math.floor(seconds/3600)]:[]),Math.floor(seconds/60)%60,seconds%60]
    .map(n=>String(n).padStart(2,'0')).join(':')
}
