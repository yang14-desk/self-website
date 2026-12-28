import { useEffect, useState } from 'react'
import { digits } from './model'
import { elapsedSeconds, statusOf, type Game, type GameStatus } from './upstream/engine/game'

export function FlagPixel() {
  return <svg aria-hidden="true" viewBox="0 0 16 16" shapeRendering="crispEdges">
    <path d="M4 1h1v12h3v2H1v-2h3z"/>
    <path fill="#ed1010" d="M5 1h2v1h3v1h3v1h2v1h-2v1h-3v1H7v1H5z"/>
  </svg>
}

export function MinePixel({wrong}:{wrong:boolean}) {
  return <svg aria-hidden="true" viewBox="0 0 16 16" shapeRendering="crispEdges">
    <path stroke="black" d="M8 0v16M0 8h16M2 2l12 12M2 14L14 2"/>
    <path d="M5 3h6v1h1v1h1v6h-1v1h-1v1H5v-1H4v-1H3V5h1V4h1z"/>
    <path fill="white" d="M5 5h2v2H5z"/>
    {wrong && <path stroke="#ec1717" strokeWidth="2" d="M1 1l14 14M1 15L15 1"/>}
  </svg>
}

export function Face({status,pressed}:{status:GameStatus,pressed:boolean}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" shapeRendering="crispEdges">
    <path fill="#151513" d="M8 1h8v1h2v1h2v2h1v2h1v2h1v6h-1v2h-1v2h-1v2h-2v1h-2v1H8v-1H6v-1H4v-2H3v-2H2v-2H1V9h1V7h1V5h1V3h2V2h2z"/>
    <path fill="#ffe629" d="M8 2h8v1h2v1h1v2h1v1h1v2h1v6h-1v2h-1v1h-1v2h-1v1h-2v1H8v-1H6v-1H5v-2H4v-1H3v-2H2V9h1V7h1V6h1V4h1V3h2z"/>
    {status==='won'?<path d="M3 8h18v1h-2v3h-1v1h-4v-1h-1v-2h-2v2h-1v1H6v-1H5V9H3z"/>:
      status==='lost'?<path stroke="black" strokeWidth="1.5" d="M6 8l4 4M6 12l4-4M14 8l4 4M14 12l4-4"/>:
      <path d="M7 8h3v4H7zM14 8h3v4h-3z"/>}
    {status==='lost'?<path d="M7 18v-2h2v-1h6v1h2v2h-2v-1H9v1z"/>:
      pressed?<path d="M10 15h1v-1h2v1h1v3h-1v1h-2v-1h-1z"/>:
      <path d="M6 14h2v2h2v1h4v-1h2v-2h2v2h-1v1h-2v1H9v-1H7v-1H6z"/>}
  </svg>
}

const segments=['abcdef','bc','abged','abgcd','fgbc','afgcd','afgecd','abc','abcdefg','abcdfg']
const bars=[
  '2,0 12,0 10,2 4,2','13,1 13,10 11,9 11,3','13,12 13,21 11,19 11,13',
  '2,22 12,22 10,20 4,20','1,12 3,13 3,19 1,21','1,1 3,3 3,9 1,10','2,11 4,10 10,10 12,11 10,12 4,12',
]
export function Display({value,label}:{value:number,label:string}) {
  return <span className="ms-led" role="img" aria-label={label+' '+value}>
    {[...digits(value)].map((n,i)=><svg key={i} viewBox="0 0 14 22" aria-hidden="true">
      {bars.map((points,k)=><polygon key={k} points={points}
        fill={(n==='-'?'g':segments[Number(n)]).includes('abcdefg'[k])?'#ff2626':'#2b0808'}/>)}
    </svg>)}
  </span>
}

export function TimerDisplay({game,active,read,text}:{game:Game,active:boolean,read:()=>number,text?:boolean}) {
  const [,refresh]=useState(0)
  const ticking=active && statusOf(game)==='playing'
  useEffect(()=>{
    if(!ticking) return
    const id=window.setInterval(()=>refresh(elapsedSeconds(game,read())),100)
    return ()=>clearInterval(id)
  },[game,ticking,read])
  if(text) return <>{elapsedSeconds(game,read())} 秒</>
  return <Display value={elapsedSeconds(game,read())} label="用时秒数"/>
}
