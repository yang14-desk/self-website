import { publishing } from '../bookmarks/publishing'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { repository } from '../workflow/repository'
import type { SupabaseClient } from '@supabase/supabase-js'
import { providers } from '../search/providers'
import Workspace from '../../app/Workspace'

type Preference = {id:string,version:number,time_zone:string,search_provider:string,focus_minutes:number,break_minutes:number}
type Props = {
  timerKey:string, scope:string, client: SupabaseClient, signal:AbortSignal, exit:()=>void, canExit:()=>boolean,
  invalidate:()=>void, modified:(value:boolean)=>void,
}
const browserZone=Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

export default function Owner({timerKey,scope,client,signal,exit,canExit,invalidate,modified}:Props) {
  const publisher=useMemo(()=>publishing(client,signal,invalidate),[client,signal,invalidate])
  const repo=useMemo(()=>repository(client,invalidate),[client,invalidate])
  const pending=useRef({preferences:false,records:false})
  const markRecords=useCallback((value:boolean)=>{
    pending.current.records=value
    modified(value || pending.current.preferences)
  },[modified])
  function markPreferences(value:boolean) {
    pending.current.preferences=value
    modified(value || pending.current.records)
  }
  const [saved,setSaved] = useState<Preference>()
  const [draft,setDraft] = useState<Preference>()
  const [remote,setRemote] = useState<Preference>()
  const [message,setMessage] = useState('正在读取偏好…')
  const [saving,setSaving] = useState(false)
  const [retry,setRetry] = useState(0)
  function accept(row:Preference) {
    setSaved(row)
    setDraft(row)
    setRemote(undefined)
    setMessage('')
    markPreferences(false)
  }
  function problem(error:{code:string}) {
    if (signal.aborted) return
    if (['42501','PGRST301','PGRST303'].includes(error.code)) invalidate()
    else setMessage('偏好未同步，请检查网络后重试。')
  }
  useEffect(()=>{
    let stale=false
    async function load() {
      const read=()=>client.from('preferences').select().abortSignal(signal).maybeSingle()
      let result=await read()
      if (signal.aborted || stale) return
      if (!result.error && !result.data) {
        result=await client.from('preferences').insert({id:crypto.randomUUID(),time_zone:browserZone})
          .select().abortSignal(signal).single()
        if (result.error?.code==='23505' && !signal.aborted && !stale) result=await read()
      }
      if (signal.aborted || stale) return
      if (result.error || !result.data) problem(result.error ?? {code:'42501'})
      else accept(result.data)
    }
    void load()
    return ()=>{ stale=true }
  },[client,signal,retry])
  useEffect(()=>{
    if (!saved || saving) return
    const stop=new AbortController()
    let revision=0
    async function refresh() {
      if (document.hidden || signal.aborted) return
      const token=++revision
      const {data,error}=await client.from('preferences').select()
        .abortSignal(AbortSignal.any([signal,stop.signal,AbortSignal.timeout(12000)])).maybeSingle()
      if (signal.aborted || stop.signal.aborted || token!==revision) return
      if (error) { problem(error); return }
      if (!data) {
        const check=await client.rpc('is_site_owner').abortSignal(signal)
        if (!signal.aborted && !stop.signal.aborted && check.data===false) invalidate()
        return
      }
      if (data.version<=saved!.version) return
      if (!pending.current.preferences) accept(data)
      else {
        setRemote(data)
        setMessage('其他设备已修改偏好，本页输入已保留。')
      }
    }
    window.addEventListener('focus',refresh)
    window.addEventListener('online',refresh)
    document.addEventListener('visibilitychange',refresh)
    const timer=window.setInterval(refresh,20000)
    return ()=>{
      stop.abort()
      window.removeEventListener('focus',refresh)
      window.removeEventListener('online',refresh)
      document.removeEventListener('visibilitychange',refresh)
      window.clearInterval(timer)
    }
  },[client,signal,saved,saving])
  function change(patch:Partial<Preference>) {
    const update={...draft!,...patch}
    setDraft(update)
    markPreferences(saved?.time_zone!==update.time_zone || saved.search_provider!==update.search_provider ||
      saved.focus_minutes!==update.focus_minutes || saved.break_minutes!==update.break_minutes)
    if (!remote) setMessage('')
  }
  async function save() {
    if (!saved || !draft || signal.aborted || saving) return
    setSaving(true)
    setMessage('保存中…')
    const {data,error} = await client.rpc('write_owned',{
      target:'preferences',row_id:saved.id,expected:saved.version,
      changes:{time_zone:draft.time_zone,search_provider:draft.search_provider,
        focus_minutes:draft.focus_minutes,break_minutes:draft.break_minutes},
    }).abortSignal(signal)
    if (signal.aborted) return
    setSaving(false)
    if (error) problem(error)
    else if (data?.status==='updated') { accept(data.row); setMessage('已同步') }
    else if (data?.status==='conflict') {
      setRemote(data.row)
      setMessage('其他设备已修改偏好，本页输入已保留。')
    } else setMessage('远端记录不存在，未保存。请刷新后重新核对。')
  }
  const valid=!!draft && [draft.focus_minutes,draft.break_minutes].every(n=>Number.isInteger(n) && n>0 && n<=2147483647)
  const account=<section className="panel settings">
    <h2>账号与偏好</h2>
    {draft && <fieldset disabled={saving}>
      <label>工作时区<select value={draft.time_zone} onChange={e=>change({time_zone:e.target.value})}>
        {[...new Set([draft.time_zone,browserZone,'UTC',...Intl.supportedValuesOf('timeZone')])].map(z=><option key={z}>{z}</option>)}
      </select></label>
      <label>默认搜索平台<select value={draft.search_provider} onChange={e=>change({search_provider:e.target.value})}>
        {providers.map(p=><option key={p.name}>{p.name}</option>)}
      </select></label>
      <div className="duration-fields">
        <label>专注时长（分钟）<input type="number" min="1" value={draft.focus_minutes||''}
          onChange={e=>change({focus_minutes:e.target.valueAsNumber})}/></label>
        <label>休息时长（分钟）<input type="number" min="1" value={draft.break_minutes||''}
          onChange={e=>change({break_minutes:e.target.valueAsNumber})}/></label>
      </div>
      {!valid && <p role="alert">时长须为正整数，最多 2147483647 分钟。</p>}
      {!remote && <button disabled={!valid} onClick={save}>保存偏好</button>}
    </fieldset>}
    <p role="status">{message}</p>
    {remote && <>
      <p>远端为 {remote.time_zone} · {remote.search_provider} · 专注 {remote.focus_minutes} 分钟 · 休息 {remote.break_minutes} 分钟</p>
      <button onClick={()=>accept(remote)}>加载远端版本</button>
      <button onClick={()=>{setSaved(remote);setRemote(undefined);setMessage('请核对输入，再保存偏好。')}}>保留本页输入</button>
    </>}
    {!saved && message.includes('未同步') && <button onClick={()=>setRetry(n=>n+1)}>重试</button>}
  </section>
  return <Workspace zone={saved?.time_zone} provider={saved?.search_provider} scope={scope} timerKey={timerKey}
    minutes={saved && {focus:saved.focus_minutes,rest:saved.break_minutes}}
    publisher={publisher} canExit={canExit} account={account} exit={exit} repo={repo} signal={signal} modified={markRecords}/>
}
