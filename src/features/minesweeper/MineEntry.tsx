import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Flag } from 'lucide-react'

type Panel = typeof import('./Minesweeper').default

export function MineEntry({menu,role,route,reminder}:{
  reminder?:ReactNode,menu:RefObject<HTMLButtonElement|null>,role:'guest'|'owner',route:string
}) {
  const trigger=useRef<HTMLButtonElement>(null)
  const [Panel,loaded]=useState<Panel>()
  const [open,show]=useState(false)
  const [failed,fail]=useState(false)
  const [attempt,retry]=useState(0)
  const previous=useRef(route)
  const loading=useRef<HTMLDialogElement>(null)

  function close() {
    loading.current?.close()
    show(false)
    const button=trigger.current
    const back=button?.getClientRects().length ? button : menu.current
    back?.focus({preventScroll:true})
  }
  useLayoutEffect(()=>{
    if(previous.current!==route) show(false)
    previous.current=route
  },[route])
  useLayoutEffect(()=>{
    if(open && !Panel) loading.current?.showModal()
  },[open,Panel])
  useEffect(()=>{
    if(!open || Panel) return
    let active=true
    import('./Minesweeper').then(module=>{
      if(active) loaded(()=>module.default)
    }).catch(()=>{ if(active) fail(true) })
    return ()=>{active=false}
  },[open,Panel,attempt])
  return <>
    <button ref={trigger} className="mol-trigger" aria-haspopup="dialog" aria-expanded={open}
      onClick={()=>{fail(false);show(true)}}><Flag/>扫雷</button>
    {!open && reminder && createPortal(reminder,document.body)}
    {createPortal(Panel ? <Panel open={open} close={close} role={role}>{open && reminder}</Panel> :
      open && <dialog className="molarity" ref={loading} aria-label="扫雷" onCancel={e=>{e.preventDefault();close()}}>
        {reminder}
        <p role="status">{failed?'扫雷加载失败，请检查网络后重试。':'正在加载扫雷…'}</p>
        <div className="mol-actions">
          {failed && <button onClick={()=>{fail(false);retry(n=>n+1)}}>重试</button>}
          <button onClick={close}>关闭</button>
        </div>
      </dialog>,document.body)}
  </>
}
