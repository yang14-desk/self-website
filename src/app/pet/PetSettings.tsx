import { useEffect, useRef, useState } from 'react'
import { Check, ChevronRight, CirclePlay, Coffee, Eye, FileImage, Flame, Moon, RotateCcw, Shield, Sparkles, Swords, Timer, Upload, X, Zap } from 'lucide-react'
import { accept, actions, defaults, hasBeam, hasDefect, keys, motionNames, originalMotion, validateClip, resolveClip, type Material, type Profile } from './model'
import { Outdated, petStore, type RecordData } from './store'
import { PetMedia } from './Media'
import { BeamPreview } from './BeamPreview'
import './settings.css'

const icons = {idle:Eye, relax:Coffee, attack:Swords, cast:Sparkles, hurt:Shield, rest:Moon, focus:Timer, tired:Flame, beam:Zap}
const options = [
  ['show','在侧栏显示鸡煲'],
  ['interact','启用互动'],
  ['sync','番茄钟联动'],
] as const

export function usePetProfile(scope:string) {
  const [saved,setSaved]=useState<RecordData>()
  const [draft,setDraft]=useState<Profile>(defaults)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState('')
  const [notice,setNotice]=useState('')
  const dirty=!!saved && (draft.size!==saved.profile.size ||
    options.some(([key])=>draft[key]!==saved.profile[key]) ||
    keys.some(key=>draft.clips[key]!==saved.profile.clips[key]))
  useEffect(()=>{
    let stop=false
    petStore(scope).then(value=>{
      if(stop)return
      const record=value??{revision:0,profile:defaults}
      setSaved(record);setDraft(record.profile)
    }).catch(()=>{if(!stop)setError('本机存储不可用，请允许浏览器存储后刷新。')})
    return ()=>{stop=true}
  },[scope])
  useEffect(()=>{
    if(!dirty)return
    function leave(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true}
    window.addEventListener('beforeunload',leave)
    return ()=>window.removeEventListener('beforeunload',leave)
  },[dirty])
  function change(profile:Profile){
    setDraft(profile);setNotice('');setError('')
  }
  async function save(){
    if(!saved || busy || !dirty)return
    setBusy('正在保存');setError('')
    try{
      const next=await petStore(scope,{profile:draft,revision:saved.revision})
      setSaved(next);setNotice('已保存到此浏览器')
    }catch(e){
      setError(e instanceof Outdated?'另一个标签页已更新设置。请刷新后核对再修改。':'保存失败。请检查浏览器可用空间，原设置未被覆盖。')
    }finally{setBusy('')}
  }
  async function importFile(key:Material,file:File) {
    if(!saved || busy)return false
    setBusy('正在检查'+actions[key][0]+'素材');setError('');setNotice('')
    try{
      const clip=await validateClip(file)
      change({...draft,clips:{...draft.clips,[key]:clip}})
      return true
    }catch(e){
      setError(e instanceof Error?e.message:'无法读取素材，原文件已保留。')
      return false
    }finally{setBusy('')}
  }
  return {draft,saved,dirty,busy,notice,error,save,change,importFile}
}

export function PetSettings({model,extra}:{model:ReturnType<typeof usePetProfile>,extra?:React.ReactNode}) {
  const {draft,saved,dirty,busy,notice,error,change,save,importFile}=model
  const [action,select]=useState<Material>('idle')
  const [iteration,replay]=useState(0)
  const [paused,pause]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)
  const picker=useRef<HTMLInputElement>(null)
  const picking=useRef<Material>('idle')
  const locked=!!busy||!saved
  const selected=draft.clips[action]
  const preview=resolveClip(draft,action)
  const original=action!=='beam' && originalMotion(draft,action)
  function source(key:Material){
    if(draft.clips[key])return '自定义'
    if(key==='beam')return '原版光束'
    if(originalMotion(draft,key))return motionNames[key]
    return draft.clips.idle?'使用待机':'未配置'
  }
  function play(key:Material){
    select(key);pause(false);replay(i=>i+1)
  }
  function remove(key:Material) {
    const clips={...draft.clips}
    delete clips[key]
    change({...draft,clips})
    play(key)
  }
  function reset(){
    if(Object.keys(draft.clips).length && !confirm('清除所有自定义素材并恢复默认设置？保存前可撤销。'))return
    change({...defaults})
    play('idle')
  }
  return <div className="pet-settings">
    <div className="pet-heading">
      <div><p>账号 <ChevronRight size={14}/> 本浏览器</p><h1>桌宠设置</h1></div>
      <div className="pet-buttons">
        <span aria-live="polite">{busy||(!saved&&!error?'加载中':dirty?'有未保存的更改':notice||'仅本机保存')}</span>
        {dirty && saved && <button disabled={locked} onClick={()=>change(saved.profile)}>撤销更改</button>}
        <button className="pet-save" disabled={locked||!dirty} onClick={save}><Check size={16}/>保存设置</button>
      </div>
    </div>
    {error && <p className="pet-error" role="alert">{error}</p>}
    {extra}
    <div className="pet-columns">
      <div className="pet-card pet-overview">
        <div className="pet-stage">
          <div className="pet-caption"><b>{actions[action][0]}</b><span>{paused?'静态参考':source(action)}</span></div>
          {action==='beam' && !selected
            ? <BeamPreview key={iteration+String(paused)} height={draft.size*280/265} still={paused}/>
            : <div className="pet-picture" key={action+iteration} data-response={paused||selected||original?'':action}
            style={{height:draft.size*280/265}}>
            <PetMedia clip={preview} still={paused} motion={original?action:undefined}/>
          </div>}
          <button onClick={()=>pause(!paused)}>{paused?'播放预览':'查看静态'}</button>
        </div>
        <div className="pet-options">
          <div className="pet-size"><b>显示高度</b>
            <div>{[96,120,144].map(size=><button key={size} disabled={locked} aria-pressed={size===draft.size}
              onClick={()=>change({...draft,size})}>{size} px</button>)}</div>
          </div>
          {options.map(([key,label])=><label key={key}>{label}
            <input type="checkbox" disabled={locked} checked={draft[key]} onChange={e=>change({...draft,[key]:e.target.checked})}/>
          </label>)}
          <p>直接拖动可拎起桌宠，松手归位。番茄钟联动时优先播放计时动作。</p>
        </div>
      </div>
      <div className="pet-card pet-library">
        <div className="pet-tools"><h2>动作素材</h2>
          <button disabled={locked} onClick={reset}><RotateCcw size={15}/>恢复默认素材</button>
        </div>
        <p>支持 PNG、WebP、GIF、MP4 和 WebM。视频静音播放。{draft.clips.idle?'未单独导入的角色动作使用自定义待机。':hasDefect?'移除自定义素材后恢复内置动作。':'本机未加载内置动作，可导入待机素材。'}</p>
        <input type="file" hidden ref={picker} accept={accept} aria-label="选择桌宠素材" onChange={async e=>{
          const file=e.currentTarget.files?.[0], key=picking.current
          e.currentTarget.value=''
          if(file && await importFile(key,file)){
            play(key)
            if(matchMedia('(max-width: 860px)').matches)document.querySelector('.pet-stage')?.scrollIntoView({block:'nearest'})
          }
        }}/>
        {keys.map(key=>{
          if(key==='beam' && !hasBeam)return null
          const clip=draft.clips[key], Icon=icons[key]
          const [name,hint]=actions[key]
          return <div className="pet-entry" key={key} data-selected={key===action}>
            <div className="pet-name"><i><Icon size={18}/></i><div><b>{name}</b><small>{hint}</small></div></div>
            <div className="pet-file">
              {clip?<><FileImage size={14}/><span title={clip.file.name}>{clip.file.name}</span>
                <button disabled={locked} aria-label={'移除'+name+'素材'} title="移除此素材" onClick={()=>remove(key)}><X size={14}/></button></>
                :<b>{source(key)}</b>}
            </div>
            <div className="pet-buttons">
              <button aria-label={'预览'+name} onClick={()=>{play(key)
                if(matchMedia('(max-width: 860px)').matches)document.querySelector('.pet-stage')?.scrollIntoView({block:'nearest'})
              }}><CirclePlay size={15}/>预览</button>
              <button aria-label={(clip||key==='idle'?'替换':'导入')+name} disabled={locked}
                onClick={()=>{picking.current=key;picker.current?.click()}}><Upload size={14}/>{clip||key==='idle'?'替换':'导入'}</button>
            </div>
          </div>
        })}
        <p className="pet-help">
          {hasBeam && <>长按桌宠或聚焦后按住空格，1.5 秒蓄满。
            {draft.clips.beam?'松手播放自定义素材，移除后恢复原版光束。':'向右移动瞄准，松开发射。'}按 Esc 取消。<br/></>}
          触发动作时侧栏播放一次，预览区循环播放。
        </p>
      </div>
    </div>
    <p className="pet-credit">更改即时试用，保存后仅保留在此浏览器。清除此站点的数据会移除自定义素材和球位记录。故障机器人、能量球与超能光束出自《Slay the Spire 2》。</p>
  </div>
}
