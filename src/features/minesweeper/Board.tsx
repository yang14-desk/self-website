import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from 'react'
import { cellView, difficultyOf, type Coord, type Game } from './upstream/engine/game'
import * as mouse from './upstream/ui/press'
import * as finger from './upstream/ui/touch'
import { FlagPixel, MinePixel } from './Pixels'

const names={hidden:'未翻开',question:'问号',flag:'红旗',exploded:'触雷',mine:'地雷',wrongFlag:'误标'}
const buttons=['left','middle','right'] as const

export function Board({game,active,grid,play,pressing}:{
  game:Game,active:boolean,grid:RefObject<HTMLDivElement|null>,
  play:(intent:mouse.Intent)=>void,pressing:(held:boolean)=>void
}) {
  const {width,height}=difficultyOf(game)
  const [cursor,select]=useState(0)
  const [press,highlight]=useState<mouse.Press>()
  const [touch,mark]=useState<finger.Touch>()
  const held=useRef<mouse.Press>(undefined)
  const contact=useRef<finger.Touch>(undefined)
  const timer=useRef<number>(undefined)
  const last=useRef<number>(-1)
  const coord=(id:number)=>({row:Math.floor(id/width),col:id%width})
  const index=({row,col}:Coord)=>row*width+col
  function locate(target:EventTarget|null) {
    const id=target instanceof Element ? target.closest('[data-square]')?.getAttribute('data-square') : null
    return id!=null ? coord(Number(id)) : undefined
  }

  function cancel() {
    window.clearTimeout(timer.current)
    held.current=undefined
    contact.current=undefined
    highlight(undefined)
    mark(undefined)
    pressing(false)
    last.current=-1
  }
  useLayoutEffect(()=>{
    if(!active) {cancel();return}
    // 第二指可能落在棋盘之外。
    function another(e:globalThis.PointerEvent) { if(!e.isPrimary) cancel() }
    window.addEventListener('blur',cancel)
    window.addEventListener('pointerdown',another,true)
    return ()=>{
      window.clearTimeout(timer.current)
      window.removeEventListener('blur',cancel)
      window.removeEventListener('pointerdown',another,true)
    }
  },[active])

  function handle(input:mouse.MouseInput) {
    if(!active || contact.current) return
    const result=mouse.applyMouse(held.current,game,input)
    held.current=result.press
    highlight(result.press)
    pressing(!!result.press)
    if(result.intent) play(result.intent)
  }
  function down(e:MouseEvent) {
    const cell=locate(e.target)
    if(!cell || e.button>2) return
    e.preventDefault()
    grid.current?.focus({preventScroll:true})
    select(index(cell))
    const number=cellView(game,cell).kind==='revealed'
    const double=e.button===0 && e.detail===2 && number && last.current===index(cell) && !held.current
    last.current=e.button===0 && number ? index(cell) : -1
    handle({type:'down',button:double?'middle':buttons[e.button],cell})
    if(double) {
      // 双击的第二次按下预览相邻格，抬起交给同一快开流程。
      last.current=-2
    }
  }
  function up(e:MouseEvent) {
    if(!held.current || e.button>2) return
    const button=last.current===-2 && e.button===0?'middle':buttons[e.button]
    if(last.current===-2) last.current=-1
    handle({type:'up',button,cell:locate(e.target)})
  }
  function gesture(input:finger.TouchInput) {
    if(!active) return
    const result=finger.applyTouch(contact.current,game,input,performance.now())
    contact.current=result.touch
    mark(result.touch)
    pressing(!!result.touch)
    if(!result.touch) window.clearTimeout(timer.current)
    if(result.intent) play(result.intent)
  }
  function start(e:PointerEvent) {
    if(e.pointerType==='mouse') return
    e.preventDefault()
    const cell=locate(e.target)
    if(!e.isPrimary || !cell || held.current) return
    select(index(cell))
    gesture({type:'down',cell,pointer:e.pointerId,at:{x:e.clientX,y:e.clientY}})
    if(contact.current) timer.current=window.setTimeout(()=>gesture({type:'held'}),finger.LONG_TOUCH_MS+1)
  }
  return <div className="ms-scroll">
    <div className="ms-grid" role="grid" aria-label="扫雷棋盘" aria-describedby="ms-help"
      ref={grid} tabIndex={0} aria-activedescendant={'ms-'+cursor}
      onContextMenu={e=>e.preventDefault()} onBlur={cancel}
      onMouseDown={down} onMouseUp={up} onMouseLeave={cancel}
      onMouseOver={e=>{if(held.current) handle({type:'point',cell:locate(e.target)})}}
      onPointerDown={start} onPointerCancel={cancel}
      onPointerMove={e=>{if(contact.current) gesture({type:'move',pointer:e.pointerId,at:{x:e.clientX,y:e.clientY}})}}
      onPointerUp={e=>{if(contact.current) gesture({type:'up',pointer:e.pointerId})}}
      onKeyDown={e=>{
        if(!active || e.altKey || e.metaKey || e.ctrlKey) return
        const {col,row}=coord(cursor)
        let next=cursor
        switch(e.key) {
          case 'ArrowLeft': if(col>0) next--; break
          case 'ArrowRight': if(col<width-1) next++; break
          case 'ArrowUp': if(row>0) next-=width; break
          case 'ArrowDown': if(row<height-1) next+=width; break
          case 'f': case 'F': case 'Enter': case ' ': {
            const cell=coord(cursor)
            if(!e.repeat) play({cell,type:e.key.toLowerCase()==='f'?'cycleMarker':
              cellView(game,cell).kind==='revealed'?'chord':'reveal'})
            break
          }
          default:return
        }
        e.preventDefault()
        select(next)
        document.getElementById('ms-'+next)?.scrollIntoView({block:'nearest',inline:'nearest'})
      }}>
      {Array.from({length:height},(_,row)=><div role="row" key={row}>
        {Array.from({length:width},(_,col)=>{
          const cell={row,col}, id=index(cell), view=cellView(game,cell)
          const clue=view.kind==='revealed'?view.clue:0
          const name=view.kind==='revealed'?clue?'数字 '+clue:'空格':names[view.kind]
          const pressed=mouse.looksPressedIn(press,game,cell)||finger.looksPressedIn(touch,game,cell)
          const raised=!pressed && ['hidden','flag','question'].includes(view.kind)
          return <div key={id} id={'ms-'+id} role="gridcell" data-square={id}
            aria-label={`第 ${row+1} 行第 ${col+1} 列，${name}`}
            className={'ms-cell'+(raised?' ms-raised':'')+(cursor===id?' ms-cursor':'')+(view.kind==='exploded'?' ms-hit':'')}
            data-number={clue||undefined}>
            {view.kind==='flag'?<FlagPixel/>:view.kind==='question'?'?':
              view.kind==='mine'||view.kind==='exploded'||view.kind==='wrongFlag'?<MinePixel wrong={view.kind==='wrongFlag'}/>:clue||null}
          </div>
        })}
      </div>)}
    </div>
  </div>
}
