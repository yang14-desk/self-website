import { useEffect, useRef, useState } from 'react'
import { updateLocal } from '../../app/device'
import type { Catalog } from '../../../shared/bookmarks'
import { applyPositions, same, type Base, type Draft, type Positions } from './draft'
import type { Publisher } from './publishing'

const changed=(draft:Draft)=>!same(draft.base.catalog,draft.work)
const fresh=(base:Base):Draft=>({base,work:base.catalog,revision:0,updated:0})

export function useDrafts(scope:string,signal:AbortSignal,api?:Publisher) {
  const [draft,set]=useState<Draft>()
  const [undo,remember]=useState<{revision:number,positions:Positions}>()
  const [ready,loaded]=useState(false)
  const [writable,allowPublish]=useState(false)
  const [verification,report]=useState('')
  const [busy,wait]=useState(false)
  const lock=useRef(false)
  const [warning,warn]=useState('')
  const [message,tell]=useState('')
  const latest=draft?.conflict
  const [run,rerun]=useState<number|null>(null)
  const [online,live]=useState<Catalog>()
  const previous=useRef<string|undefined>(undefined)

  async function exclusive(action:()=>Promise<void>) {
    if (lock.current || signal.aborted) return false
    lock.current=true
    wait(true)
    try { await action(); return true }
    catch {
      if (!signal.aborted && !draft?.sending) tell('操作未完成，请检查存储或发布服务后重试。')
      return false
    } finally { lock.current=false;wait(false) }
  }
  const readLocal=()=>updateLocal<Draft>('drafts',scope,d=>d,signal)
  async function readBase():Promise<Base> {
    const {publishEnabled,online,...base}=await api!.read()
    signal.throwIfAborted()
    allowPublish(publishEnabled)
    if (online) live(online.catalog)
    return base
  }
  async function restore() {
    try {
      const row=await readLocal()
      if (signal.aborted) return
      previous.current=row?.stamp
      warn('')
      set(row)
      // 恢复时更新公开预览和冲突对照，保留原始 SHA、修订与本机操作。
      if (row && api) {
        try {
          const current=await readBase()
          // 已拒绝的草稿刷新后仍需处理冲突，不能用新基线替换原始对照。
          if (row.sending) {
            await resolveSubmission(row,current,false)
          } else if (row.conflict && current.commitSha===row.base.commitSha && !changed(row)) {
            // 兼容旧版留下的误报。只在确认同一提交且没有本机改动时清理。
            await persist({...row,conflict:undefined})
          } else if (row.conflict && current.commitSha!==row.base.commitSha) {
            if (row.conflict==='pending' || row.conflict.commitSha!==current.commitSha)
              await persist({...row,conflict:current})
            tell('仓库已有新版，请核对差异并重新预览。')
          }
        } catch { tell('仓库暂时无法读取，已保留本机草稿。') }
      }
      loaded(true)
    } catch { warn('本机存储不可用，无法读取草稿。请检查浏览器设置后刷新。') }
  }
  useEffect(()=>{void exclusive(restore)},[scope])

  async function persist(input:Draft) {
    // 采用新提交或解决冲突后，旧工作流的核对结果不再适用。
    if (input.conflict || input.base.commitSha!==draft?.base.commitSha) report('')
    const keep=changed(input)||input.target||input.sending||input.conflict
    const next={...input,stamp:keep?crypto.randomUUID():undefined}
    set(next)
    try {
      await updateLocal<Draft>('drafts',scope,old=>{
        if (old?.stamp!==previous.current) throw Error('stale')
        return keep?next:undefined
      },signal)
      previous.current=next.stamp
      warn('')
      return true
    } catch (e) {
      warn(e instanceof Error && e.message==='stale'?'其他标签已经修改草稿。本页输入已保留，请先复制，再刷新核对。':
        '本机保存失败，本页输入已保留。请勿刷新。')
      return false
    }
  }

  function open(data:Catalog) {
    return exclusive(async()=>{
      if (draft && (draft.stamp || warning || undo)) return
      tell('')
      if (!api) {set(fresh({catalog:data,blobSha:'demo',commitSha:'demo'}));return}
      const {online,publishEnabled,...base}=await api.read()
      allowPublish(publishEnabled)
      report('')
      if (online) live(online.catalog)
      else tell('暂时无法核对线上版本，公开预览沿用本站已加载的内容。')
      set(fresh(base))
    })
  }
  function verifyBase() {
    return exclusive(async()=>{
      if (!api || !draft) return
      report('')
      const {online,success,failed,runId,current}=await api.status(draft.base.commitSha)
      const matches=online?.blobSha===draft.base.blobSha && same(online.catalog,draft.base.catalog)
      if (online) live(online.catalog)
      const workflow=success?'成功':failed?'失败':'待核对'
      report('提交 '+draft.base.commitSha.slice(0,8)+' · 工作流 '+(runId??'')+' '+workflow+
        (current?'':' · 分支已有更新')+(matches?' · 线上版本与基线一致':online?' · 线上内容或版本有差异':' · 线上版本待核对'))
    })
  }
  async function edit(work:Catalog,base=draft!.base,positions?:Positions) {
    let saved=false
    await exclusive(async()=>{
      if (draft?.sending || (latest && base!==latest)) return
      const next={...draft!,work,base,conflict:undefined,revision:draft!.revision+1,updated:Date.now()}
      remember(positions?{revision:next.revision,positions}:undefined)
      if (!next.target) tell('')
      saved=await persist(next)
    })
    return saved
  }
  const canUndo=!!draft && undo?.revision===draft.revision && !latest && !draft.sending && !warning && !busy
  function undoSort() {
    if (canUndo && undo) return edit(applyPositions(draft.work,undo.positions))
  }
  function discard() {
    return exclusive(async()=>{
      if (!draft || draft.sending) throw Error()
      remember(undefined)
      const clean={...draft,work:draft.base.catalog,conflict:undefined}
      if (!await persist(clean)) {set(draft);throw Error()}
      if (!draft.target) {set(undefined);tell('')}
    })
  }
  async function accepted(base:Base,source:Draft) {
    await persist({...source,base,target:{...base,previousCommitSha:source.base.commitSha},sending:undefined})
    tell('已提交，部署中')
  }
  async function resolveSubmission(source:Draft,remote:Base,manual:boolean) {
    if (same(remote.catalog,source.sending)) {
      await accepted(remote,source)
      return
    }
    const stale=remote.blobSha!==source.base.blobSha || remote.commitSha!==source.base.commitSha
    // 回执丢失后仓库可能短暂返回旧记录。自动读取不能解除已确认快照的保护。
    if (!stale && !manual) {
      tell('提交结果未知，仓库暂未显示本次提交。请稍后核对状态。')
      return
    }
    await persist({...source,sending:undefined,conflict:stale?remote:undefined})
    tell(stale?'仓库已有新版，请核对差异并重新预览。':'提交失败，仓库基线未变。请检查后重试。')
  }
  async function reconcile(source:Draft,manual=false) {
    const rejected=source.conflict==='pending'
    tell(rejected?'正在读取仓库新版…':'提交结果未知，正在核对仓库…')
    let remote:Base
    try { remote=await readBase() }
    catch { tell(rejected?'暂时无法读取仓库新版，请稍后核对。':'提交结果未知，请先核对仓库。');return }
    if (rejected) {
      if (remote.commitSha===source.base.commitSha) {
        tell('仓库仍返回提交前版本，请稍后核对。')
        return
      }
      await persist({...source,conflict:remote})
      tell('仓库已有新版，请核对差异并重新预览。')
      return
    }
    await resolveSubmission(source,remote,manual)
  }
  function publish(snapshot:Draft) {
    return exclusive(async()=>{
      if (!api || !writable || snapshot!==draft || warning || draft.target || draft.sending || latest || !changed(draft)) return
      remember(undefined)
      const pending={...draft,sending:draft.work}
      if (!await persist(pending)) return
      tell('正在提交…')
      try {
        const result=await api.submit(pending.base.blobSha,pending.work)
        if (!signal.aborted) await accepted(result,pending)
      } catch (error) {
        if (signal.aborted) return
        if ((error as {context?:Response})?.context?.status===409) {
          // 服务端已明确拒绝，后续读取延迟或失败都不能放开旧稿重发。
          const rejected:Draft={...draft,conflict:'pending'}
          if (await persist(rejected)) await reconcile(rejected)
        } else await reconcile(pending)
      }
    })
  }

  function check() {
    return exclusive(async()=>{
      if (!api || !draft || warning) return
      if (draft.sending || draft.conflict==='pending') return reconcile(draft,true)
      const target=draft.target
      if (!target) return
      // 每次重新核对前撤下旧运行链接，网络异常时不能沿用上次的分支判断。
      rerun(null)
      try {
        const result=await api.status(target.commitSha)
        if (signal.aborted) return
        if (result.online?.blobSha===target.blobSha && same(result.online.catalog,target.catalog)) {
          live(result.online.catalog)
          await persist({...draft,target:undefined})
          tell('已发布')
        } else if (!result.current) {
          const remote=await readBase()
          // 提交回执可能先于仓库读取接口更新。上一提交不能当作并发新版。
          if (remote.commitSha===target.previousCommitSha) {
            tell('仓库仍返回提交前版本，保留部署跟踪，请稍后核对。')
          } else if (remote.blobSha!==target.blobSha) {
            await persist({...draft,target:undefined,conflict:remote})
            tell('仓库已更新，请核对新版，勿重跑旧部署。')
          } else tell('分支已有新提交，正在等待线上版本，请勿重跑旧部署。')
        } else if (!result.online) {
          tell((result.failed?'工作流失败，':'')+'线上版本待核对，请稍后重试。无需再次提交收藏。')
        } else if (result.failed && result.runId) {
          rerun(result.runId)
          tell('部署失败，请核对分支仍指向该提交，再重跑工作流。无需再次提交收藏。')
        } else if (result.failed) {
          tell('部署失败，工作流编号待核对。请稍后重试。')
        } else if (result.success) {
          tell('工作流成功，等待线上核对。无需再次提交收藏。')
        } else tell('已提交，部署中，等待线上核对。')
      } catch { tell('部署状态待核对，请稍后重试。') }
    })
  }
  useEffect(()=>{
    if (!draft?.target || warning || !api) return
    const timer=window.setInterval(()=>{if (!document.hidden) void check()},15000)
    return ()=>window.clearInterval(timer)
  },[draft,warning,api,run])

  async function beforeExit() {
    if (lock.current) return false
    if (warning || draft?.sending || (draft && changed(draft))) return false
    const stored=await readLocal().catch(()=>null)
    if (stored===null) {warn('无法核对本机草稿。');return false}
    if (stored && (changed(stored)||stored.sending)) {
      remember(undefined)
      previous.current=stored.stamp
      set(stored)
      return false
    }
    return true
  }
  return {canUndo,undoSort,ready,busy,draft,latest,run,online,warning,message,open,edit,discard,publish,check,beforeExit,
    retry:()=>exclusive(async()=>{if (draft) await persist(draft); else await restore()}),
    dirty:!!draft && changed(draft),enabled:!!api && writable,connected:!!api,verification,verifyBase}
}
export type Drafts=ReturnType<typeof useDrafts>
