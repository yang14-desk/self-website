import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {BeamCast} from './BeamCast'
import {Hyperbeam} from './Hyperbeam'
import {fullMs,holdMs,shotMs} from './model'

// 从长按已识别的时刻开始演示。静态参考固定在主光束展开时。
export function BeamPreview({height,still}:{height:number,still:boolean}){
  const stage=useRef<HTMLDivElement>(null)
  const [box,setBox]=useState<DOMRectReadOnly>()
  const [start,restart]=useState(()=>performance.now()-holdMs)
  const [firing,fire]=useState(still)
  useLayoutEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setBox(entry.contentRect))
    observer.observe(stage.current!)
    return ()=>observer.disconnect()
  },[])
  useEffect(()=>{
    if(still)return
    const timer=window.setTimeout(()=>{
      if(firing)restart(performance.now()-holdMs)
      fire(!firing)
    },firing?shotMs+300:fullMs-holdMs)
    return ()=>clearTimeout(timer)
  },[firing,still])
  // 给扩散光环留出空间，避开上方标题和下方播放按钮。
  const size=Math.min(height*.75,(box?.width??0)*.31,(box?.height??0)*.43)
  const center=(box?.width??0)*.25,top=(box?.height??0)/2-size*.32
  const pulse={size,start,released:firing?start+fullMs:undefined,
    origin:{x:center+size*.11,y:top+size*.27}}
  const freezeAt=still?start+fullMs+300:undefined
  return <div ref={stage} className="pet-beam-stage" aria-hidden="true">
    {box && size>0 && <>
      <div className="pet-picture" style={{left:center-size/2,top,width:size,height:size}}>
        <BeamCast pulse={pulse} freezeAt={freezeAt}/>
      </div>
      <Hyperbeam pulse={pulse} preview={box} freezeAt={freezeAt}/>
    </>}
  </div>
}
