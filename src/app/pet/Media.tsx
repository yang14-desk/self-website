import { useState, useEffect } from 'react'
import { builtIn, gestureMs, hasDefect, type Action, type Clip } from './model'

function Fallback() {
  const [missing,setMissing]=useState(false)
  if(!hasDefect || missing)return null
  return <img data-motion="idle" src={builtIn+'idle.png'} alt="" draggable={false} onError={()=>setMissing(true)}/>
}

// 短动作每次单独播放，避免与设置页同一张动图共享进度。
function Motion({action,still}:{action:Action,still:boolean}) {
  const src=builtIn+action+(still?'.png':'.webp')
  const restart=!still && !!gestureMs[action]
  const [url,setUrl]=useState('')
  const [broken,fail]=useState(false)
  useEffect(()=>{
    if(!restart)return
    const controller=new AbortController()
    let objectURL=''
    fetch(src,{signal:controller.signal}).then(response=>{
      if(!response.ok)throw Error()
      return response.blob()
    }).then(blob=>{
      if(controller.signal.aborted)return
      objectURL=URL.createObjectURL(blob)
      setUrl(objectURL)
    }).catch(()=>{if(!controller.signal.aborted)fail(true)})
    return ()=>{controller.abort();if(objectURL)URL.revokeObjectURL(objectURL)}
  },[restart,src])
  if(broken)return <Fallback/>
  return <img data-motion={action} src={restart?url||builtIn+action+'.png':src}
    alt="" draggable={false} onError={()=>fail(true)}/>
}

export function PetMedia({clip,still=false,motion}:{clip?:Clip,still?:boolean,motion?:Action}) {
  const file=still?clip?.poster:clip?.file
  const [media,setMedia]=useState<{file:Blob,url:string}>()
  const [broken,fail]=useState(false)
  useEffect(()=>{
    fail(false)
    if(!file){setMedia(undefined);return}
    const url=URL.createObjectURL(file)
    setMedia({file,url})
    return ()=>URL.revokeObjectURL(url)
  },[file])
  if (motion) return <Motion key={motion+still} action={motion} still={still}/>
  if (!file) return null
  if (media?.file!==file) return null
  if (broken) return <Fallback/>
  if (file.type.startsWith('video/')) {
    return <video src={media?.url} muted loop autoPlay playsInline disablePictureInPicture
      onError={()=>fail(true)} aria-hidden="true"/>
  }
  return <img src={media.url} alt="" draggable={false} onError={()=>fail(true)}/>
}
