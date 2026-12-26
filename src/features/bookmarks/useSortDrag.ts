import {useLayoutEffect,useRef,useState,type PointerEvent as ReactPointer} from 'react'
import {entryName,type Draft,type Entry,type Scope} from './draft'

type Marker={id:string,name:string,x:number,y:number,gap?:number,rank?:number}

// gap 是包含原行在内的行间位置。原行保留高度，越过它后名次减一。
function locate(list:HTMLElement,x:number,y:number,from:number) {
  const bounds=list.getBoundingClientRect()
  if (x<bounds.left || x>bounds.right || y<bounds.top || y>bounds.bottom ||
    x<0 || x>=innerWidth || y<0 || y>=innerHeight) return
  let gap=0
  for (const row of list.children) {
    const rect=row.getBoundingClientRect()
    if (y<rect.top+rect.height/2) break
    gap++
  }
  return {gap,rank:gap>from?gap-1:gap}
}

export function useSortDrag(draft:Draft,scope:Scope,disabled:boolean,drop:(from:number,to:number)=>void) {
  const list=useRef<HTMLDivElement>(null)
  const stop=useRef<(()=>void)|null>(null)
  const [marker,mark]=useState<Marker>()
  useLayoutEffect(()=>()=>stop.current?.(),[draft,scope,disabled])

  function start(event:ReactPointer<HTMLButtonElement>,item:Entry,from:number) {
    if (disabled || stop.current || !event.isPrimary || event.button!==0) return
    const handle:HTMLButtonElement=event.currentTarget
    const {pointerId,clientX:startX,clientY:startY}=event
    handle.setPointerCapture(pointerId)
    const listeners=new AbortController()
    const options={signal:listeners.signal}
    let x=startX,y=startY,active=false,frame=0
    function cancel() {
      listeners.abort()
      cancelAnimationFrame(frame)
      stop.current=null
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId)
      mark(undefined)
    }
    stop.current=cancel
    function position() {
      return locate(list.current!,x,y,from)
    }
    function paint() {
      frame=0
      const target=position()
      mark({id:item.id,name:entryName(item),x,y,...target})
      if (!target) return
      const edge=Math.min(80,innerHeight/5)
      const distance=y<edge?y-edge:Math.max(0,y-innerHeight+edge)
      if (!distance) return
      const previous=scrollY
      const bounds=list.current!.getBoundingClientRect()
      const delta=Math.sign(distance)*Math.ceil(24*(distance/edge)**2)
      // 在指针触及列表首尾时停止，避免滚过落点导致取消。
      window.scrollBy(0,Math.max(Math.ceil(bounds.top-y),Math.min(Math.floor(bounds.bottom-y),delta)))
      if (previous!==scrollY) frame=requestAnimationFrame(paint)
    }
    function move(e:PointerEvent) {
      if (e.pointerId!==pointerId) return
      x=e.clientX
      y=e.clientY
      if (!active && Math.hypot(x-startX,y-startY)<6) return
      active=true
      if (!frame) frame=requestAnimationFrame(paint)
    }
    handle.addEventListener('pointermove',move,options)
    handle.addEventListener('pointerup',e=>{
      if (e.pointerId!==pointerId) return
      move(e)
      const target=active && position()
      cancel()
      if (target && target.rank!==from) drop(from,target.rank)
    },options)
    for (const type of ['lostpointercapture','pointercancel'] as const) {
      handle.addEventListener(type,e=>{if (e.pointerId===pointerId) cancel()},options)
    }
    window.addEventListener('blur',cancel,options)
    window.addEventListener('keydown',e=>{if (e.key==='Escape') cancel()},options)
  }
  return {list,marker,start}
}
