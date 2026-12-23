export type Durations = {focus:number, rest:number}
type Phase = keyof Durations
export type Round =
  | {phase:Phase, state:'ready'}
  | {phase:Phase, state:'running', end:number, duration:number}
  | {phase:Phase, state:'paused', left:number, duration:number}
export const initial:Round={phase:'focus',state:'ready'}
export type Action='start'|'pause'|'resume'|'reset'|'check'

export function remaining(round:Round, minutes:Durations, now:number) {
  switch(round.state) {
    case 'ready': return minutes[round.phase]*60000
    case 'paused': return round.left
    case 'running': return Math.max(0, Math.min(round.duration, round.end-now))
  }
}

export function advance(round:Round, minutes:Durations, action:Action, now:number):Round {
  const {phase,state}=round
  const left=remaining(round,minutes,now)
  if (state==='running' && !left) return {state:'ready',phase:phase==='focus'?'rest':'focus'}
  if (action==='reset') return state==='ready'?initial:{state:'ready',phase}
  if (action==='start' && state==='ready') return {phase,state:'running',end:now+left,duration:left}
  if (action==='pause' && state==='running') return {phase,state:'paused',left,duration:round.duration}
  if (action==='resume' && state==='paused') return {phase,state:'running',end:now+left,duration:round.duration}
  return round
}

export function displayTime(ms:number) {
  const seconds=Math.ceil(ms/1000)
  return [Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}
