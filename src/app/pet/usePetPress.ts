import {useCallback,useEffect,useRef,useState,type ButtonHTMLAttributes} from 'react'
import {hasBeam,holdMs} from './model'
import {beamTextures} from './beamTextures'
import type {Pulse} from './beamMotion'

type Press={
  id:number|'space',button:HTMLButtonElement,x:number,y:number,start:number,
  mode:'pending'|'drag'|'charge',timer:number
}

export function usePetPress(enabled:boolean,releaseMs:number,tap:()=>void,onTakeOver:()=>void){
  const active=useRef<Press|null>(null)
  const aim=useRef<{x:number,y:number}|null>(null)
  const [pulse,setPulse]=useState<Pulse|null>(null)
  const clear=useCallback(()=>{
    const p=active.current
    if(!p)return
    active.current=null
    clearTimeout(p.timer)
    p.button.style.translate=''
    if(p.id!=='space' && p.button.hasPointerCapture(p.id))p.button.releasePointerCapture(p.id)
  },[])
  const cancel=useCallback(()=>{clear();setPulse(null)},[clear])

  useEffect(()=>{
    if(!enabled){cancel();return}
    function escape(e:KeyboardEvent){
      if(e.key==='Escape' && active.current){
        e.stopPropagation()
        cancel()
      }
    }
    window.addEventListener('keydown',escape,true)
    window.addEventListener('blur',cancel)
    window.addEventListener('resize',cancel)
    window.addEventListener('hashchange',cancel)
    return ()=>{
      clear()
      window.removeEventListener('keydown',escape,true)
      window.removeEventListener('blur',cancel)
      window.removeEventListener('resize',cancel)
      window.removeEventListener('hashchange',cancel)
    }
  },[enabled,clear,cancel])
  useEffect(()=>{
    if(pulse?.released===undefined)return
    const timer=window.setTimeout(()=>setPulse(null),releaseMs)
    return ()=>clearTimeout(timer)
  },[pulse,releaseMs])

  function charge(p:Press){
    if(!hasBeam||active.current!==p||p.mode!=='pending')return
    p.mode='charge'
    onTakeOver()
    const box=p.button.getBoundingClientRect()
    aim.current=null
    setPulse({origin:{x:box.left+box.width*.5+box.height*.11,y:box.top+box.height*.27},size:box.height,start:p.start})
  }
  function begin(button:HTMLButtonElement,id:Press['id'],x=0,y=0){
    if(!enabled||active.current)return
    if(id!=='space')button.setPointerCapture(id)
    const p:Press={id,button,x,y,start:performance.now(),mode:'pending',timer:0}
    active.current=p
    setPulse(null)
    if(hasBeam){
      void beamTextures()
      p.timer=window.setTimeout(()=>charge(p),holdMs)
    }
  }
  function finish(id:Press['id']){
    const p=active.current
    if(!p||p.id!==id||!enabled)return
    const now=performance.now()
    if(now-p.start>=holdMs)charge(p)
    clear()
    if(p.mode==='charge')setPulse(previous=>previous && {...previous,released:now})
    if(p.mode==='pending')tap()
  }

  const handlers:ButtonHTMLAttributes<HTMLButtonElement>={
    onPointerDown(e){
      if(e.isPrimary&&e.button===0)begin(e.currentTarget,e.pointerId,e.clientX,e.clientY)
    },
    onPointerMove(e){
      const p=active.current
      if(!enabled||!p||e.pointerId!==p.id)return
      if(p.mode==='charge'){
        aim.current={x:e.clientX,y:e.clientY}
        return
      }
      const dx=e.clientX-p.x,dy=e.clientY-p.y
      if(p.mode==='pending'){
        if(Math.hypot(dx,dy)<6)return
        clearTimeout(p.timer)
        p.mode='drag'
        onTakeOver()
      }
      const el=p.button,bounds=el.parentElement!
      const limit=Math.max(0,(bounds.clientWidth-Math.max(el.offsetWidth,el.querySelector('img')?.offsetWidth??0))/2)
      el.style.translate=Math.max(-limit,Math.min(limit,dx))+'px '+Math.max(el.offsetHeight-bounds.clientHeight,Math.min(0,dy))+'px'
    },
    onPointerUp:e=>finish(e.pointerId),
    onPointerCancel:e=>{if(active.current?.id===e.pointerId)cancel()},
    onLostPointerCapture:e=>{if(active.current?.id===e.pointerId)cancel()},
    onContextMenu:e=>{if(enabled&&hasBeam)e.preventDefault()},
    onBlur(){if(active.current)cancel()},
    onKeyDown(e){
      if(e.key!==' ')return
      e.preventDefault()
      if(!e.repeat)begin(e.currentTarget,'space')
    },
    onKeyUp(e){
      if(e.key===' '){e.preventDefault();finish('space')}
    },
    // 指针在抬起时已处理，保留回车和辅助技术的激活事件。
    onClick:e=>{if(!e.detail&&!active.current)tap()},
  }
  return {handlers,aim,pulse:enabled?pulse:null}
}
