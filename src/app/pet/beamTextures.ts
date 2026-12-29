import { textureNames } from '../../../shared/hyperbeam'
import { hasBeam } from './model'

type Sheet=HTMLCanvasElement
function surface(w:number,h:number){
  const canvas=document.createElement('canvas')
  canvas.width=w
  canvas.height=h
  return canvas.getContext('2d',{willReadFrequently:true})!
}

async function loadImages(){
  const entries=await Promise.all(textureNames.map(async name=>{
    const image=new Image()
    image.src=import.meta.env.BASE_URL+'local-pet/hyperbeam/'+name+'.png'
    await image.decode()
    const g=surface(image.naturalWidth,image.naturalHeight)
    g.drawImage(image,0,0)
    return [name,g.getImageData(0,0,image.naturalWidth,image.naturalHeight)] as const
  }))
  return Object.fromEntries(entries) as Record<typeof textureNames[number],ImageData>
}

// Godot 贴图中红色通道存放查色表索引，灰度喷点用亮度控制透明度。
function tint(source:ImageData,kind:'windup'|'end'|'light'|'mask'|'spikes'|'halo'|'star'|'white'){
  const {width,height,data}=source
  const g=surface(width,height)
  const result=g.createImageData(width,height)
  const pixels=result.data
  for(let i=0;i<data.length;i+=4){
    const value=data[i]
    let color=0xffffff,alpha=data[i+3]
    if(kind==='mask'||kind==='halo'||kind==='white'){
      color=kind==='halo'?0x0049b2:kind==='mask'?0x63efff:0xffffff
      alpha=value*alpha/255
    }else if(kind==='star'){
      color=value>170?0x135190:0x77dcff
    }else if(kind==='spikes'){
      color=value>162?0xffffff:0x75ddff
      alpha=Math.min(alpha,Math.max(0,(value-50)*2))
    }else if(kind==='windup'){
      color=value<197?0x99e0ff:0xffffff
    }else if(kind==='end'){
      color=value<97?0x1f3fa6:value<197?0x00b3ff:0xffffff
    }else{
      color=value<110?0x2d9fff:value<190?0x9cecff:0xffffff
    }
    pixels[i]=color>>16
    pixels[i+1]=(color>>8)&255
    pixels[i+2]=color&255
    pixels[i+3]=alpha
  }
  g.putImageData(result,0,0)
  return g.canvas
}

// 按 laser_line 材质做一次滚动周期。主图红通道与静止的叠加图相加，
// 蓝通道产生纵向偏移。复用小画布，避免每帧读回整屏像素。
function laserCycle(line:ImageData,overlay:ImageData){
  const frames:Sheet[]=[]
  const height=192
  for(let frame=0;frame<12;frame++){
    const g=surface(256,height)
    const rgba=g.createImageData(256,height)
    const out=rgba.data
    const offset=Math.round(frame*256/12)
    for(let x=1;x<256;x++){
      const u=x/255
      const width=u<.1 ? .697*(1-(1-u*10)**2) : .697+.303*(u-.1)/.9
      const sx=(x-offset+256)%256
      const displacement=(line.data[(128*256+(x+offset)%256)*4+2]/255-.5)*.18*width
      for(let y=0;y<height;y++){
        const sy=Math.floor(128+((y+.5)/height-.5-displacement)*256/width)
        if(sy<0||sy>255)continue
        const k=(sy*256+sx)*4
        const value=line.data[k]+overlay.data[(sy*256+x)*4]*.39
        const i=(y*256+x)*4
        const bright=1+1.45*Math.exp(-u*8)
        const dark=value>=83 && value<162
        out[i]=value>=209?255:0
        out[i+1]=value>=209?255:(dark?47:238)*bright
        out[i+2]=(dark?188:255)*bright
        out[i+3]=line.data[k+3]
      }
    }
    g.putImageData(rgba,0,0)
    frames.push(g.canvas)
  }
  return frames
}

async function prepare(){
  const images=await loadImages()
  return {
    line:laserCycle(images.line,images.overlay),
    core:tint(images.core,'light'),
    windup:tint(images.windup,'windup'),
    end:tint(images.windup,'end'),
    impact:tint(images.impact,'light'),
    flare:tint(images.flare,'star'),
    glow:tint(images.glow,'mask'),
    halo:tint(images.glow,'halo'),
    speck:tint(images.speck,'mask'),
    spark:tint(images.speck,'white'),
    spikes:tint(images.spikes,'spikes'),
  }
}
export type BeamTextures=Awaited<ReturnType<typeof prepare>>
let pending:Promise<BeamTextures|null>|undefined
export function beamTextures(){
  if(!hasBeam)return Promise.resolve(null)
  return pending??=prepare().catch(()=>{pending=undefined;return null})
}
