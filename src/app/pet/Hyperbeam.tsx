import { useLayoutEffect, useRef, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { holdMs, powerAt, shotMs } from './model'
import { beamPath, clamp, collapse, ignite, vanish, type Pulse } from './beamMotion'
import { beamTextures, type BeamTextures } from './beamTextures'

type Aim=RefObject<{x:number,y:number}|null>
type Graphics=CanvasRenderingContext2D
const tau=2*Math.PI

function sprite(g:Graphics,sheet:HTMLCanvasElement,cols:number,rows:number,frame:number,
  x:number,w:number,h=w){
  const sw=sheet.width/cols,sh=sheet.height/rows
  g.drawImage(sheet,frame%cols*sw,Math.floor(frame/cols)*sh,sw,sh,x-w/2,-h/2,w,h)
}

// 录屏的光环一侧渐尖，向外扩散时由白转青、逐渐变细。
function wave(g:Graphics,progress:number,radius:number,angle=0,taper=.9){
  if(progress<0||progress>=1)return
  g.save()
  g.rotate(angle)
  const r=radius*(1-(1-progress)**3*.48)
  const w=radius*.069*(1-progress)**1.45
  g.beginPath()
  for(const side of [1,-1]){
    for(let i=0;i<=80;i++){
      const u=side===1?i/80:1-i/80,a=u*tau
      const d=r+side*w*(1-taper*Math.abs(u*2-1))
      g.lineTo(Math.cos(a)*d,Math.sin(a)*d)
    }
  }
  g.closePath()
  g.globalAlpha*=clamp((1-progress)*4)
  g.fillStyle=progress<.45?'white':'#acffff'
  g.fill()
  g.restore()
}

function rays(g:Graphics,size:number,progress:number){
  const directions=[1.73,1.39,-.44,.55,-.73,.8,-1.01,.25]
  const gradient=g.createLinearGradient(0,0,3.4*size,0)
  gradient.addColorStop(0,'white')
  gradient.addColorStop(.5,'#fffffffa')
  gradient.addColorStop(1,'#ffffff00')
  for(const [i,angle] of directions.entries()){
    const phase=clamp((progress-i*.065)/.55)
    if(!phase)continue
    const length=size*(3.4+i%3*.7)
    const w=length*(.003+.07*Math.sin(Math.PI*phase)**2)
    g.save()
    g.rotate(angle)
    g.fillStyle=gradient
    g.globalAlpha*=clamp(phase*6)*(.95-.55*phase**4)
    g.beginPath()
    g.moveTo(0,0)
    g.lineTo(length,-w)
    g.lineTo(length,w)
    g.fill()
    g.restore()
  }
}

function burst(g:Graphics,a:BeamTextures,size:number,t:number,inward=false){
  for(let i=0;i<(inward?20:12);i++){
    const u=inward?(t/.75+i*.618)%1:clamp(t/(.45+.04*(i%8)))
    if(u<=0||u>=1)continue
    const d=(inward?1-u:1-(1-u)**2)*size*(.63+.12*(i%6))
    g.save()
    g.rotate(i*2.4)
    g.globalAlpha*=Math.sin(u*Math.PI)
    sprite(g,i%3?a.spark:a.speck,1,1,0,d,size*(.23+.06*(i%5)),size*.08)
    g.restore()
  }
}

function charge(g:Graphics,a:BeamTextures,size:number,t:number,p:number,hit:number,aimed:boolean){
  const wobble=Math.sin(t*12)
  rays(g,size,p)
  wave(g,p*1.24,size*.72,.2)
  wave(g,p*1.8,size*.46,.75)
  burst(g,a,size,t,true)
  const r=size*(.2+.65*clamp(p*2.5)+.045*wobble)
  g.save()
  g.globalAlpha*=.54
  sprite(g,a.halo,1,1,0,0,r*1.55)
  sprite(g,a.glow,1,1,0,0,r)
  g.restore()
  sprite(g,a.core,2,2,Math.floor(t*18)%4,0,r)
  // 预瞄保留细线，不把宽幅起手帧压在角色身上。
  if(aimed||p>.8){
    g.save()
    g.globalAlpha*=aimed ? .84 : clamp((p-.8)*5)
    const end=aimed?hit:size*1.9
    const line=g.createLinearGradient(0,0,end,0)
    line.addColorStop(0,'white')
    line.addColorStop(1,aimed?'#148fda':'#56cfff00')
    g.strokeStyle=line
    g.lineWidth=1.6
    g.beginPath();g.moveTo(0,0);g.lineTo(end,0);g.stroke()
    if(aimed){
      g.beginPath();g.arc(end,0,8,0,tau);g.stroke()
    }
    g.restore()
  }
  g.strokeStyle=p===1?'#ffdb75':'#b9fcff'
  g.lineWidth=p===1?2.2:1.5
  g.beginPath();g.arc(0,0,size*(.27+.008*wobble),-tau/4,tau*(p-.25));g.stroke()
}

function trails(g:Graphics,a:BeamTextures,size:number,t:number,length:number){
  for(let i=0;i<40;i++){
    const life=.45+i%6*.055
    const u=(t-(i*.618%1)*.9+.21)/life
    if(u<=0||u>=1)continue
    g.save()
    g.globalAlpha*=Math.sin(u*Math.PI)
    g.translate(0,(i%2?1:-1)*size*(.36+.048*(i%8)+.2*u))
    sprite(g,i%3?a.spark:a.speck,1,1,0,u*length,size*(.35+.14*(i%5)),size*.078)
    g.restore()
  }
}

// 目标处的闪光与发射口分开计时。环和深蓝星芒叠在贯穿的白芯之上。
function impact(g:Graphics,a:BeamTextures,t:number,size:number,hit:number){
  if(t<ignite||t>=vanish)return
  g.save()
  g.translate(hit,0)
  const phase=(t-ignite)/.17
  const fade=clamp((t-collapse)/.2)
  const r=size*(.36+.04*Math.sin(phase*tau))
  g.globalAlpha*=1-fade
  wave(g,(phase+.78)%1,size*.41,phase+.3,.75)
  wave(g,phase%1,size*.43,phase,.48)
  for(let i=0;i<3;i++){
    const u=(phase+i/3)%1
    g.save()
    g.translate((i-1)*r*.72,0)
    g.rotate(i*2+.25)
    sprite(g,a.flare,2,2,Math.floor(u*4),0,r*(.36+.74*Math.sin(u*Math.PI)))
    g.restore()
  }
  if(fade>0){
    g.rotate(Math.PI/2)
    sprite(g,a.spikes,1,1,0,0,r*2.6,r*3.5)
  }
  g.restore()
}

function fire(g:Graphics,a:BeamTextures,t:number,size:number,length:number,hit:number){
  const live=t-ignite,tail=t-collapse
  if(t<ignite){
    g.save()
    g.globalAlpha*=1-t/ignite
    rays(g,size,1)
    g.restore()
    // 先是一条细线，再按素材的四格翻页张开。
    const frame=t<.08?0:t<.125?1:t<.16?2:3
    const h=frame===0?size*.6:frame===1?size*.95:size*1.75
    const reach=frame===1?length*1.94:length
    sprite(g,a.windup,1,4,frame,reach/2,reach,h)
    sprite(g,a.core,2,2,Math.floor(t*18)%4,0,size*(.66+t*4))
    if(t<.08){
      g.fillStyle='#a3eaff'
      g.fillRect(0,-size*.011,length,size*.022)
    }
  }else if(t<collapse){
    const frame=Math.floor(live*10*a.line.length)%a.line.length
    const h=size*(1.88+.055*Math.cos(live*39))
    g.drawImage(a.line[frame],0,-h/2,length,h)
    g.save()
    g.globalAlpha*=.57
    sprite(g,a.glow,1,1,0,0,size*2.15)
    g.globalAlpha*=.32
    g.rotate(live*.75)
    for(let i=0;i<8;i++){
      g.rotate(tau/8)
      sprite(g,a.glow,1,1,0,size*.48,size*1.25,size*.17)
    }
    g.restore()
    // 发射口的白芯与光柱相接，沿光路渐隐。
    const flash=g.createLinearGradient(0,0,size*.96,0)
    flash.addColorStop(0,'white')
    flash.addColorStop(.44,'#ffffffed')
    flash.addColorStop(1,'#ffffff00')
    g.fillStyle=flash
    g.beginPath()
    g.moveTo(0,-size*.08)
    g.lineTo(size*.37,-size*.31)
    g.lineTo(size,.03*size)
    g.lineTo(size*.37,size*.31)
    g.lineTo(0,size*.08)
    g.fill()
    wave(g,(live%.165)/.23,size*.76,0,.12)
    if(live>=.165)wave(g,(live%.165+.165)/.23,size*.76,0,.12)
    sprite(g,a.core,2,2,Math.floor(live*22)%4,0,size*(1.43+.09*Math.cos(live*39)))
  }else{
    if(t<vanish){
      const u=tail/(vanish-collapse)
      const h=size*(.13*(1-u)+1.58*Math.max(0,1-tail/.066)**2)
      // 收束先闪出一对刀锋，再只留细长的蓝白残线。
      if(tail<.14){
        for(const side of [-1,1]){
          g.save()
          g.rotate(side*Math.PI/2)
          sprite(g,a.impact,3,2,Math.floor(tail/.14*6),0,size*.59,size*2.24)
          g.restore()
        }
      }
      if(tail<.065)sprite(g,a.end,1,4,3,length/2,length,h)
      for(const [i,color] of ['#153dbc','#00bcff','#ffffff'].entries()){
        const w=h*[1,.68,.46][i]
        g.fillStyle=color
        g.beginPath()
        g.moveTo(0,0)
        g.lineTo(size*.56,-w/2)
        g.lineTo(length,-w/2)
        g.lineTo(length,w/2)
        g.lineTo(size*.56,w/2)
        g.fill()
      }
    }
    wave(g,tail/.38,size*1.02,-.4)
    wave(g,tail/.24,size*.7,.35)
    burst(g,a,size,tail)
  }
  impact(g,a,t,size,hit)
  if(live>=0){
    burst(g,a,size,live)
    trails(g,a,size,live,length)
  }
}

function draw(g:Graphics,a:BeamTextures,pulse:Pulse,now:number,width:number,height:number,aim?:Aim){
  const {origin,size,start,released}=pulse
  const p=powerAt((released??now)-start)
  const t=(now-(released??start+holdMs))/1000
  const {aimed,angle,hit,length}=beamPath(pulse,aim?.current??null,width,height)
  const firing=released!==undefined
  const scale=size*(firing ? .48+.52*p : 1)
  g.translate(origin.x,origin.y)
  // 浅色工作台上只在发射口和光路附近压暗，保留卡片与导航可见。
  g.save()
  g.globalAlpha=firing?clamp((1.19-t)/.48):clamp(t*7)
  const r=size*(firing?3.8-1.4*clamp(t/.24):3.8)
  const shade=g.createRadialGradient(0,0,0,0,0,r)
  shade.addColorStop(0,'#03213155')
  shade.addColorStop(.23,'#05243492')
  shade.addColorStop(1,'#042a4200')
  g.fillStyle=shade
  g.fillRect(-r,-r,r*2,r*2)
  g.restore()
  g.rotate(angle)
  if(firing){
    g.save()
    g.globalAlpha=clamp(t/.19)*clamp((1.1-t)/.41)
    const h=scale*1.19
    const shade=g.createLinearGradient(0,-h,0,h)
    const cap=g.createRadialGradient(0,0,0,0,0,h)
    for(const [i,color] of ['#1aaace66','#03467550','#09284900'].entries()){
      shade.addColorStop(.5-i*.25,color)
      shade.addColorStop(.5+i*.25,color)
      cap.addColorStop(i*.5,color)
    }
    g.fillStyle=cap
    g.fillRect(-h,-h,h,h*2)
    g.fillStyle=shade
    g.fillRect(0,-h,length,h*2)
    g.restore()
    fire(g,a,t,scale,length,hit)
  }else{
    charge(g,a,size,Math.max(0,t),p,hit,aimed)
  }
}

// 侧栏使用全屏画布，动作素材预览只在卡片内绘制。
type Props={pulse:Pulse} & ({aim:Aim,preview?:never,freezeAt?:never}|
  {aim?:never,preview:{width:number,height:number},freezeAt?:number})
export function Hyperbeam({pulse,aim,preview,freezeAt}:Props){
  const ref=useRef<HTMLCanvasElement>(null)
  useLayoutEffect(()=>{
    const canvas=ref.current!
    const g=canvas.getContext('2d')
    if(!g)return
    let stopped=false,frame=0
    const scale=Math.min(devicePixelRatio,1.5)
    const width=preview?.width??innerWidth,height=preview?.height??innerHeight
    canvas.width=Math.ceil(width*scale)
    canvas.height=Math.ceil(height*scale)
    g.scale(scale,scale)
    void beamTextures().then(assets=>{
      if(!assets||stopped)return
      const render=(time:number)=>{
        g.clearRect(0,0,width,height)
        g.save()
        draw(g,assets,pulse,Math.max(time,pulse.released??pulse.start),width,height,aim)
        g.restore()
        if(freezeAt===undefined && (pulse.released===undefined||time-pulse.released<shotMs))frame=requestAnimationFrame(render)
      }
      render(freezeAt??performance.now())
    })
    return ()=>{stopped=true;cancelAnimationFrame(frame)}
  },[pulse,aim,preview,freezeAt])
  if(preview)return <canvas className="pet-beam-preview" aria-hidden="true" ref={ref}/>
  return createPortal(<canvas className="pet-hyperbeam" aria-hidden="true" ref={ref}/>,document.body)
}
