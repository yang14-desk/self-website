import { powerAt } from './model'

type Point={x:number,y:number}
export type Pulse={origin:Point, size:number, start:number, released?:number}
export const clamp=(value:number)=>Math.max(0,Math.min(1,value))

// 录屏 3.12 秒处出现引导线，以此为松手时刻。单位为秒。
export const ignite=.19, collapse=.69, vanish=.94

// 本机施法动作共 37 帧。第 9 帧举手，16 帧俯身，30 帧起收手。
export function castFrame(pulse:Pulse,now:number){
  if(pulse.released===undefined){
    const p=powerAt(now-pulse.start)
    return Math.floor(p<.32 ? p/.32*10 : 10+(p-.32)/.68*8)
  }
  const t=Math.max(0,now-pulse.released)/1000
  return Math.min(36,Math.floor(t<collapse ? 18+11*t/collapse : 29+30*(t-collapse)))
}

export function beamPath({origin,size}:Pulse,pointer:Point|null,width:number,height:number){
  const aimed=!!pointer && pointer.x>origin.x+size*.62
  const dx=aimed?Math.min(pointer.x,width)-origin.x:width-origin.x
  const dy=aimed?Math.min(height,Math.max(pointer.y,0))-origin.y:0
  const angle=Math.atan2(dy,dx)
  const edge=Math.min((width-origin.x)/Math.cos(angle),
    dy===0?Infinity:(dy>0?height-origin.y:origin.y)/Math.abs(Math.sin(angle)))
  // 命中点在束内。光束穿过目标，斜射也要让两侧外缘完整越过视口。
  return {aimed,angle,hit:aimed?Math.hypot(dx,dy):Math.min(size*3.65,edge*.69),length:edge+size}
}
