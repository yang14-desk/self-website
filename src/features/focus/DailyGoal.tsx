import {useContext,useLayoutEffect,useState} from 'react'
import {Flame,Target} from 'lucide-react'
import {Modal} from '../bookmarks/Editor'
import {DirtyContext} from '../workflow/Draft'
import type {DurationSettings} from './durations'
import {duration,streak,type Day} from './history'

function GoalEditor({settings,close}:{settings:DurationSettings,close:()=>void}){
  const [base,reset]=useState({version:settings.current.version,goal:settings.goal})
  const [input,edit]=useState(String(base.goal??120))
  const [error,fail]=useState('')
  const [saving,setSaving]=useState(false)
  const mark=useContext(DirtyContext)
  const dirty=input!==String(base.goal??120)
  useLayoutEffect(()=>{
    if(!dirty)return
    const key=Symbol()
    mark(key,true)
    return ()=>mark(key,false)
  },[dirty,mark])
  const stale=base.version!==settings.current.version
  const valid=/^\d+$/.test(input)&&Number(input)>0&&Number(input)<=1440
  const busy=saving||settings.busy
  async function save(value:number|null){
    if(busy||stale)return
    setSaving(true)
    try{
      const message=await settings.saveGoal(base.version,value)
      if(message)fail(message)
      else close()
    }catch{fail('目标保存失败，请稍后重试。')}
    finally{setSaving(false)}
  }
  return <Modal title="每日专注目标" close={()=>{if(!busy)close()}}>
    <form className="fc-goal-form" onSubmit={e=>{e.preventDefault();if(valid)void save(Number(input))}}>
      <label>目标时长（分钟）<input type="number" min="1" max="1440" step="1" required autoFocus
        value={input} disabled={busy} onChange={e=>{edit(e.target.value);fail('')}}/></label>
      {!valid&&<span role="alert">请输入 1 至 1440 之间的整数。</span>}
      <p>目标只影响今天的进度。每天累计满 5 分钟就计入连续专注天数。</p>
      {stale?<div role="alert">偏好已更新，当前目标{settings.goal===null?'已关闭':'为 '+settings.goal+' 分钟'}。
        <button type="button" className="link" onClick={()=>{
          reset({version:settings.current.version,goal:settings.goal})
          edit(String(settings.goal??120))
          fail('')
        }}>加载最新设置</button>
      </div>:error&&<span role="alert">{error}</span>}
      <div className="row actions">
        {base.goal!==null&&<button type="button" className="link" disabled={busy||stale} onClick={()=>void save(null)}>关闭目标</button>}
        <button type="button" disabled={busy} onClick={close}>取消</button>
        <button className="primary" disabled={busy||stale||!valid}>{saving?'保存中…':'保存目标'}</button>
      </div>
    </form>
  </Modal>
}

export function DailyGoal({days,today,settings}:{days?:Map<string,Day>,today:string,settings:DurationSettings}){
  const [editing,setEditing]=useState(false)
  const ms=days?.get(today)?.ms??0
  const count=days&&streak(days,today)
  const target=(settings.goal??0)*60000
  const reached=ms>=target
  return <div className="fc-goal">
    <div className="fc-goal-line">
      <span className="fc-streak" title="每天累计满 5 分钟计入连续天数">
        <Flame size={16}/>连续专注 <b>{count??'—'} 天</b>
        {!!count&&ms<300000&&<small>截至昨天</small>}
      </span>
      <button type="button" className="link" aria-haspopup="dialog" disabled={settings.busy}
        onClick={()=>setEditing(true)}><Target size={15}/>{target?'调整目标':'设置目标'}</button>
    </div>
    {!!target&&<div className="fc-progress">
      <div>每日目标 {duration(target)}<strong>{!days?'—':reached?'已达标':'还差 '+duration(target-ms,true)}</strong></div>
      {days&&<progress value={Math.min(ms,target)} max={target} aria-label="今日目标进度"/>}
    </div>}
    {editing&&<GoalEditor settings={settings} close={()=>setEditing(false)}/>}
  </div>
}
