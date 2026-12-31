import { publishing } from '../bookmarks/publishing'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { repository } from '../workflow/repository'
import type { SupabaseClient } from '@supabase/supabase-js'
import { providers } from '../search/providers'
import { changedMinutes, validMinutes, type DurationSettings } from '../focus/durations'
import {focusRepo} from '../focus/repository'
import Workspace from '../../app/Workspace'

type Preference = {id:string,version:number,time_zone:string,search_provider:string,focus_minutes:number,break_minutes:number,focus_goal_minutes:number|null}
type Props = {
  timerKey:string, scope:string, client: SupabaseClient, signal:AbortSignal, exit:()=>void, canExit:()=>boolean,
  invalidate:()=>void, modified:(value:boolean)=>void,
}
const browserZone=Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
const durations=(row:Preference)=>({version:row.version,focus:row.focus_minutes,rest:row.break_minutes})
const differs=(a:Preference,b:Preference)=>a.time_zone!==b.time_zone || a.search_provider!==b.search_provider ||
  a.focus_minutes!==b.focus_minutes || a.break_minutes!==b.break_minutes

export default function Owner({timerKey,scope,client,signal,exit,canExit,invalidate,modified}:Props) {
  const publisher=useMemo(()=>publishing(client,signal,invalidate),[client,signal,invalidate])
  const historyRepo=useMemo(()=>focusRepo(client,invalidate),[client,invalidate])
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
    markPreferences(!!saved && differs(saved,update))
    if (!remote) setMessage('')
  }
  async function save(expected:number,changes:Partial<Preference>,quick=false) {
    if (!saved || !draft || signal.aborted || saving) return '偏好正在同步，请稍后重试。'
    setSaving(true)
    setMessage('保存中…')
    const {data,error} = await client.rpc('write_owned',{
      target:'preferences',row_id:saved.id,expected,changes,
    }).abortSignal(AbortSignal.any([signal,AbortSignal.timeout(15000)]))
    if (signal.aborted) return
    setSaving(false)
    if (error) {
      problem(error)
      return '未能确认保存结果，请检查网络后重试。'
    }
    if (data?.status==='updated') {
      const row:Preference=data.row
      if (!quick || !differs(saved,draft)) accept(row)
      else {
        // 只合并已提交字段，账号页尚未提交的其他输入仍是草稿。
        const merged={...row}
        for(const key of ['time_zone','search_provider'] as const)
          if(draft[key]!==saved[key]) merged[key]=draft[key]
        for(const key of ['focus_minutes','break_minutes'] as const)
          if(!(key in changes) && draft[key]!==saved[key]) merged[key]=draft[key]
        const dirty=differs(row,merged)
        setSaved(row)
        setDraft(merged)
        setRemote(remote && dirty ? row : undefined)
        markPreferences(dirty)
        setMessage(dirty?(changes.focus_goal_minutes!==undefined?'已保存目标':'已保存时长')+'，其他偏好仍有未保存的修改。':'已同步')
        return
      }
      setMessage('已同步')
      return
    }
    if (data?.status==='conflict') {
      if (quick && !differs(saved,draft)) accept(data.row)
      else {
        setRemote(data.row)
        setMessage('其他设备已修改偏好，本页输入已保留。')
      }
      return changes.focus_goal_minutes!==undefined?'其他设备已修改偏好，请核对最新目标。':'其他设备已修改偏好，请核对最新时长。'
    }
    const missing='远端记录不存在，未保存。请刷新后重新核对。'
    setMessage(missing)
    return missing
  }
  const settings:DurationSettings|undefined=saved && draft ? {
    current:durations(remote??saved),busy:saving,
    goal:(remote??saved).focus_goal_minutes??null,
    saveGoal:(version,minutes)=>save(version,{focus_goal_minutes:minutes},true),
    draft:changedMinutes(durations(saved),durations(draft)),
    save:(version,patch)=>save(version,{
      ...(patch.focus!==undefined && {focus_minutes:patch.focus}),
      ...(patch.rest!==undefined && {break_minutes:patch.rest}),
    },true)
  }:undefined
  const valid=!!draft && [draft.focus_minutes,draft.break_minutes].every(validMinutes)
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
      {!remote && saved && <button disabled={!valid} onClick={()=>void save(saved.version,{
        time_zone:draft.time_zone,search_provider:draft.search_provider,
        focus_minutes:draft.focus_minutes,break_minutes:draft.break_minutes,
      })}>保存偏好</button>}
    </fieldset>}
    <p role="status">{message}</p>
    {remote && <>
      <p>远端为 {remote.time_zone} · {remote.search_provider} · 专注 {remote.focus_minutes} 分钟 · 休息 {remote.break_minutes} 分钟</p>
      <button onClick={()=>accept(remote)}>加载远端版本</button>
      <button onClick={()=>{setSaved(remote);setRemote(undefined);setMessage('请核对输入，再保存偏好。')}}>保留本页输入</button>
    </>}
    {!saved && message.includes('未同步') && <button onClick={()=>setRetry(n=>n+1)}>重试</button>}
  </section>
  return <Workspace historyRepo={historyRepo} zone={saved?.time_zone} provider={saved?.search_provider} scope={scope} timerKey={timerKey}
    settings={settings} retryPreferences={message.includes('未同步')?()=>{setMessage('正在读取偏好…');setRetry(n=>n+1)}:undefined}
    publisher={publisher} canExit={canExit} account={account} exit={exit} repo={repo} signal={signal} modified={markRecords}/>
}
