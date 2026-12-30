import {useCallback,useEffect,useRef,useState} from 'react'
import type {RoundCommit} from '../../features/focus/Focus'
import {clockOrb,enqueue,evokeScale,initialRack,kinds,maxSlots,orbLayout,orbNames,resizeRack,type Orb,type Rack} from './orbs'
import {PetMedia} from './Media'
import './orbs.css'

const base=import.meta.env.BASE_URL+'local-pet/orbs/'
const sources:Record<Orb,string>={lightning:'新增今日任务',frost:'开始一轮专注',dark:'新增未来计划',plasma:'休息自然结束',glass:'创建新便签'}
type Change={next:Rack,evoked?:Orb,added?:Orb}
const legacyMaxSlots=10
async function withRackLock(key:string,run:()=>void){
  if(navigator.locks)await navigator.locks.request(key,run)
  else run()
}
function read(key:string):Rack {
  const value=localStorage.getItem(key)
  if(!value)return initialRack
  const rack:Rack=JSON.parse(value)
  if(!Number.isInteger(rack.slots)||rack.slots<1||rack.slots>legacyMaxSlots||!Array.isArray(rack.balls)||
    rack.balls.length>rack.slots||!rack.balls.every(orb=>kinds.includes(orb))||!Number.isSafeInteger(rack.revision))
    throw Error('球位记录无效')
  if(rack.slots>maxSlots){
    const next=resizeRack(rack,maxSlots)
    localStorage.setItem(key,JSON.stringify(next))
    return next
  }
  return rack
}
export function useOrbRack(scope:string,signal:AbortSignal){
  const key='pet-orbs-v1:'+scope
  const [change,set]=useState<Change>({next:initialRack})
  const [error,fail]=useState('')
  const refresh=useCallback(async ()=>{
    if(signal.aborted)return
    try{
      await withRackLock(key,()=>{
        if(signal.aborted)return
        const next=read(key)
        set(old=>old.next.revision===next.revision?old:{next})
      })
    }catch{fail('无法读取本机球位，请检查浏览器存储。')}
  },[key,signal])
  useEffect(()=>{
    refresh()
    const sync=(event:StorageEvent)=>{if(event.key===key||event.key===null)refresh()}
    window.addEventListener('storage',sync)
    return ()=>window.removeEventListener('storage',sync)
  },[key,refresh])
  const commit=useCallback(async (transform:(current:Rack)=>Change)=>{
    if(signal.aborted)return
    try{
      const transaction=()=>{
        if(signal.aborted)return
        const current=read(key),result=transform(current)
        if(result.next!==current)localStorage.setItem(key,JSON.stringify(result.next))
        set(result);fail('')
      }
      await withRackLock(key,transaction)
    }catch(e){
      if(!signal.aborted)fail(e instanceof Error&&e.message==='stale'?'球位已变化，请重新确认。':'球位保存失败，请检查浏览器存储。')
    }
  },[key,signal])
  const add=useCallback((orb?:Orb)=>{
    if(orb)void commit(rack=>({...enqueue(rack,orb),added:orb}))
  },[commit])
  const clock=useCallback<RoundCommit>((a,b)=>add(clockOrb(a,b)),[add])
  function resize(count:number){
    const rack=change.next,extra=rack.balls.length-count
    if(extra>0&&!confirm('将从最前面移出'+extra+'颗球（'+rack.balls.slice(0,extra).map(b=>orbNames[b]).join('、')+'），不触发激发。确定缩减吗？'))return
    void commit(current=>{
      if(current.revision!==rack.revision)throw Error('stale')
      return {next:resizeRack(current,count)}
    })
  }
  return {clock,add,change,resize,error}
}

function status({added,evoked,next}:Change){
  if(!added)return next.balls.length?'下次满槽先激发'+orbNames[next.balls[0]]:'等待第一颗球'
  return (evoked?'激发'+orbNames[evoked]+'，':'')+orbNames[added]+'入槽'
}

// 数据在写入时就已结算。动画独立排队，避免连续保存时正在播放的首球被替换。
export function OrbStrip({change,arc,still=false}:{change:Change,arc:ReturnType<typeof orbLayout>,still?:boolean}){
  const [frame,show]=useState<Change>({next:change.next})
  const lastSeen=useRef(change)
  const pending=useRef<Change[]>([])
  const timer=useRef(0)
  const [step,move]=useState<'out'|'in'|'rest'>('rest')
  useEffect(()=>()=>{clearTimeout(timer.current);timer.current=0;pending.current=[]},[])
  useEffect(()=>{
    const fresh=lastSeen.current!==change
    lastSeen.current=change
    function advance(){
      const item=pending.current.shift()
      if(!item){move('rest');timer.current=0;return}
      show(item)
      function enter(){move('in');timer.current=window.setTimeout(advance,340)}
      if(item.evoked){
        move('out');timer.current=window.setTimeout(enter,460)
      }else enter()
    }
    if(!fresh||!change.added||still||matchMedia('(prefers-reduced-motion: reduce)').matches||document.hidden){
      clearTimeout(timer.current);timer.current=0;pending.current=[];show(change);move('rest')
      return
    }
    pending.current.push(change)
    if(!timer.current)advance()
  },[change,still])
  const {next,evoked}=frame
  const balls=step==='out'&&evoked?[evoked,...next.balls.slice(0,-1)]:next.balls
  const staticOnly=still||matchMedia('(prefers-reduced-motion: reduce)').matches
  const {points,diameter}=arc
  return <div className="orb-strip" data-order={balls.join(',')} data-step={step}
    style={{'--evoke-size':evokeScale*100+'%'} as React.CSSProperties}
    role="img" aria-label={'能量球 '+balls.length+'/'+next.slots+' 按激发顺序 '+balls.map(b=>orbNames[b]).join('、')}>
    {points.map(({x,y},i)=>{
      const kind=balls[i],out=step==='out'&&i===0,arriving=step==='in'&&i===balls.length-1
      const from=step==='in'&&evoked?points[i+1]:undefined
      return <div key={i} className={'orb-slot'+(arriving?' entering':'')+(out?' evoking':'')+(from?' advancing':'')}
        style={{left:'calc(50% + '+x+'px)',bottom:y,width:diameter,height:diameter,
          '--dx':(from?from.x-x:0)+'px','--dy':(from?y-from.y:0)+'px'} as React.CSSProperties}
        title={'第'+(i+1)+'位 · '+(kind?orbNames[kind]:'空位')+(i===0&&balls.length===next.slots?' · 下次先激发':'')}>
        {kind?<img key={out?frame.next.revision:'idle'} draggable={false} alt=""
          src={base+kind+(staticOnly?'.png':out?'-evoke.webp':'-idle.webp')}/>:
          <svg className="orb-empty" viewBox="0 0 24 24" aria-hidden="true">
            {[0,120,240].map(angle=><path key={angle} transform={'rotate('+angle+' 12 12)'}
              d="M7.6 1.45 A11.45 11.45 0 0 1 22.9 8.55 Q18.7 1.25 10.4 3.3Z"/>)}
          </svg>}
      </div>
    })}
  </div>
}

function Trial({slots}:{slots:number}){
  const [trial,update]=useState<Change>({next:{...initialRack,slots}})
  const stage=useRef<HTMLDivElement>(null)
  const [width,setWidth]=useState(300)
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setWidth(entry.contentRect.width))
    observer.observe(stage.current!)
    return ()=>observer.disconnect()
  },[])
  const arc=orbLayout(slots,width,222,126)
  function test(orb:Orb){
    update(old=>({...enqueue(old.next,orb),added:orb}))
  }
  return <div className="orb-trial">
    <div className="orb-examples">
      {kinds.map(b=><button key={b} type="button" onClick={()=>test(b)} aria-label={'试放'+orbNames[b]}>
        <img src={base+b+'.png'} alt=""/><b>{orbNames[b]}</b><small>{sources[b]}</small>
      </button>)}
    </div>
    <div className="orb-result">
      <div><b>独立试放</b><output>{status(trial)}</output>
        <button type="button" onClick={()=>update({next:{...initialRack,slots,balls:Array.from({length:slots},(_,i)=>kinds[i%kinds.length])}})}>填满示例</button>
      </div>
      <div className="orb-stage" ref={stage}>
        <div className="orb-model" style={{height:arc.actor}}>
          <PetMedia motion="idle" still={matchMedia('(prefers-reduced-motion: reduce)').matches}/>
        </div>
        <OrbStrip change={trial} arc={arc}/>
      </div>
      <button type="button" onClick={()=>update({next:{...initialRack,slots}})}>清空试放</button>
    </div>
  </div>
}

export function OrbSettings({model}:{model:ReturnType<typeof useOrbRack>}){
  const {change,resize,error}=model
  const {slots,balls}=change.next
  return <section aria-label="能量球设置" className="orb-panel">
    <div className="orb-heading">
      <div><h2>能量球</h2><p>从右向左沿弧线入槽。满槽时先激发最右侧的球，其余向右补位，新球从左侧加入。</p></div>
      <label>球位数<select value={slots} onChange={e=>resize(Number(e.target.value))}>
        {Array.from({length:maxSlots},(_,i)=><option key={i} value={i+1}>{i+1}{i===2?'（默认）':''}</option>)}
      </select><small>自动保存到本机</small></label>
    </div>
    <p className="orb-actual" aria-live="polite">当前球位 {balls.length} / {slots}　{balls.length?'激发顺序　'+balls.map(b=>orbNames[b]).join(' → '):'空'}　{change.added&&status(change)}</p>
    {error&&<p role="alert">{error}</p>}
    <p>点下方任意球试放，不会改变侧栏球位或创建记录。调整球位数会重置试放。</p>
    <Trial key={slots} slots={slots}/>
  </section>
}
