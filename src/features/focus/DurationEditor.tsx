import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { DirtyContext } from '../workflow/Draft'
import type { Durations, Round } from './clock'
import { changedMinutes, phaseNames, phases, rebaseInputs, validMinutes, type DurationSettings } from './durations'

const fields=(minutes:Durations)=>({focus:String(minutes.focus),rest:String(minutes.rest)})

export function DurationEditor({settings,round,close}:{
  settings:DurationSettings,round:Round,close:(saved:boolean)=>void
}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const initialPhase=useRef(round.phase)
  const mark=useContext(DirtyContext)
  const [base,setBase]=useState(settings.current)
  const [input,setInput]=useState(()=>fields(base))
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const [replace,setReplace]=useState(false)
  const latest=settings.current
  const stale=latest.version!==base.version
  const dirty=phases.some(key=>input[key]!==String(base[key]))
  const minutes={focus:Number(input.focus),rest:Number(input.rest)}
  const invalid=phases.find(key=>!/^\d+$/.test(input[key]) || !validMinutes(minutes[key]))
  const patch=changedMinutes(base,minutes)
  const conflicts=phases.filter(key=>patch[key]!==undefined && settings.draft?.[key]!==undefined &&
    settings.draft[key]!==patch[key])
  useLayoutEffect(()=>{
    const node=dialog.current!
    node.showModal()
    node.querySelector<HTMLInputElement>('input[name='+initialPhase.current+']')!.select()
    return ()=>node.close()
  },[])
  useLayoutEffect(()=>{
    if(!dirty)return
    const key=Symbol()
    mark(key,true)
    return ()=>mark(key,false)
  },[dirty,mark])
  function review(keep:boolean) {
    setInput(keep?rebaseInputs(base,input,latest):fields(latest))
    setBase(latest)
    setReplace(false)
    setError('')
  }
  async function submit() {
    if(saving || settings.busy || stale || invalid || (conflicts.length && !replace))return
    if(!Object.keys(patch).length)return close(false)
    setSaving(true)
    setError('')
    const message=await settings.save(base.version,patch)
    if(!message)return close(true)
    setSaving(false)
    setError(message)
  }
  return <dialog className="editor duration-editor" ref={dialog} aria-label="调整番茄钟时长"
    onCancel={event=>{event.preventDefault();if(!saving)close(false)}}>
    <h2>调整番茄钟时长</h2>
    <form className="edit-fields" onSubmit={event=>{event.preventDefault();void submit()}}>
      <div className="duration-fields">
        {phases.map(key=><label key={key}>{phaseNames[key]}
          <span><input aria-label={phaseNames[key]+'时长（分钟）'} inputMode="numeric" autoComplete="off"
            name={key} value={input[key]} readOnly={saving} aria-invalid={invalid===key}
            onChange={event=>{setInput({...input,[key]:event.target.value});setReplace(false);setError('')}}/>
            <small>分钟</small></span>
        </label>)}
      </div>
      <p aria-live="polite">{round.state==='ready'?'保存后更新待开始的时长。':'本轮进度不变。新时长从下一轮或重置后生效。'}</p>
      {invalid && <p role="alert">{phaseNames[invalid]}时长须为 1 至 2147483647 的整数。</p>}
      {stale && !saving ? <div className="conflict">
        <p role="alert">其他设备已修改偏好。最新设置为专注 {latest.focus} 分钟、休息 {latest.rest} 分钟。</p>
        <button type="button" className="link" onClick={()=>review(false)}>加载最新设置</button>
        <button type="button" className="link" onClick={()=>review(true)}>保留我的修改</button>
      </div>:<>
        {!invalid && conflicts.length>0 && <label className="replace-draft">
          <input type="checkbox" checked={replace} disabled={saving} onChange={e=>setReplace(e.target.checked)}/>
          替换账号页未保存的{conflicts.map(key=>{
            const value=settings.draft?.[key]
            return phaseNames[key]+'时长（'+(value?value+' 分钟':'未填写')+'）'
          }).join('、')}
        </label>}
        {error && <p role="alert">{error}</p>}
      </>}
      <div className="row actions">
        <button type="button" disabled={saving} onClick={()=>close(false)}>取消</button>
        <button type="submit" className="primary" disabled={saving || settings.busy || stale || !!invalid ||
          (!!conflicts.length && !replace)}>{saving?'保存中…':'保存'}</button>
      </div>
    </form>
  </dialog>
}
