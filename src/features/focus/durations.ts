import type { Durations } from './clock'

export type VersionedDurations = Durations & {version:number}
export type DurationSettings = {
  goal:number|null
  saveGoal:(version:number,minutes:number|null)=>Promise<string|undefined>
  current:VersionedDurations
  draft?:Partial<Durations>
  busy?:boolean
  save:(version:number,patch:Partial<Durations>)=>Promise<string|undefined>
}
export const phases=['focus','rest'] as const
export const phaseNames={focus:'专注',rest:'休息'}
export const validMinutes=(n:number)=>Number.isInteger(n) && n>0 && n<=2147483647

export function changedMinutes(base:Durations,next:Durations) {
  const patch:Partial<Durations>={}
  for(const phase of phases) if(next[phase]!==base[phase]) patch[phase]=next[phase]
  return patch
}

export function rebaseInputs(base:Durations,input:Record<keyof Durations,string>,latest:Durations) {
  const result={...input}
  for(const phase of phases) {
    if(input[phase]===String(base[phase])) result[phase]=String(latest[phase])
  }
  return result
}
