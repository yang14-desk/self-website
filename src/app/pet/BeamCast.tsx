import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {castFrame,type Pulse} from './beamMotion'
import {builtIn} from './model'
import {PetMedia} from './Media'

// 用同一份施法 WebP 跟随按压进度，长按时停在俯身帧，不让动图循环。
export function BeamCast({pulse,freezeAt}:{pulse:Pulse,freezeAt?:number}){
  const ref=useRef<HTMLCanvasElement>(null)
  const latest=useRef(pulse)
  useLayoutEffect(()=>{latest.current=pulse},[pulse])
  const [ready,setReady]=useState(false)
  useEffect(()=>{
    const g=ref.current?.getContext('2d')
    if(!g||typeof ImageDecoder==='undefined')return
    const controller=new AbortController()
    const {signal}=controller
    let decoder:ImageDecoder|undefined,frame=0,last=-1
    async function play(ctx:CanvasRenderingContext2D){
      const response=await fetch(builtIn+'cast.webp',{signal})
      if(!response.ok)return
      const data=await response.arrayBuffer()
      if(signal.aborted)return
      const source=new ImageDecoder({data,type:'image/webp'})
      decoder=source
      await source.tracks.ready
      if(signal.aborted||source.tracks.selectedTrack?.frameCount!==37)return
      async function update(){
        const index=castFrame(latest.current,freezeAt??performance.now())
        if(last!==index){
          const {image}=await source.decode({frameIndex:index})
          try{
            if(signal.aborted)return
            ctx.clearRect(0,0,280,280)
            ctx.drawImage(image,0,0,280,280)
            if(last===-1)setReady(true)
            last=index
          }finally{image.close()}
        }
        if(freezeAt===undefined)frame=requestAnimationFrame(tick)
      }
      function tick(){void update().catch(()=>{if(!signal.aborted)setReady(false)})}
      tick()
    }
    void play(g).catch(()=>{if(!signal.aborted)setReady(false)})
    return ()=>{controller.abort();cancelAnimationFrame(frame);decoder?.close()}
  },[freezeAt])
  return <>
    <canvas ref={ref} width={280} height={280} hidden={!ready} aria-hidden="true" data-motion="cast"/>
    {!ready && <PetMedia still={freezeAt!==undefined} motion={pulse.released===undefined?'idle':'cast'}/>}
  </>
}
