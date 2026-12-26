import { repo } from '../../../shared/target'
import { useEffect, useState } from 'react'
import type { Catalog } from '../../../shared/bookmarks'
import { Collection } from './Collection'
import { Editor, Modal } from './Editor'
import { favoriteChanges, changes, compare, groups, merge, same, type Base, type Choices, type Draft } from './draft'
import type { Drafts } from './useDrafts'
import './manager.css'

function Difference({base,work}:{base:Catalog,work:Catalog}) {
  const impact=favoriteChanges(base,work)
  return <>{impact && <p className="sort-impact">{impact}</p>}{groups.map(group=>{
    const {added,changed,deleted,reordered,contentCount}=changes(base,work,group)
    return <details key={group}>
      <summary>{group==='categories'?'分类':'收藏'}　新增 {added.length} · 内容修改 {contentCount} · 删除 {deleted.length}{reordered?' · 顺序已调整':changed.length>contentCount?' · 序号有变化':''}</summary>
      <pre>{JSON.stringify({新增:added,字段变化含排序:changed.map(row=>({原:base[group].find(x=>x.id===row.id),现:row})),删除:deleted},null,2)}</pre>
    </details>
  })}</>
}

function Resolve({model,latest,preview}:{model:Drafts,latest:Base,preview:()=>void}) {
  const {draft}=model
  const [selected,choose]=useState<Choices>(new Map())
  const [error,warn]=useState('')
  const rows=compare(draft!.base.catalog,draft!.work,latest.catalog)
  return <div className="conflict">
    <h3>版本冲突 · 仓库新版 {latest.blobSha.slice(0,8)}</h3>
    <p>未冲突的改动已预选。同时修改、删除或排序冲突需要逐项选择。同序号的新增项会依次顺延，请在发布前核对顺序。</p>
    {rows.filter(r=>!same(r.mine,r.theirs)).map(row=><div key={row.id}>
      <strong>{row.group==='categories'?'分类':'收藏'} · {row.id} · {selected.has(row.id)?'已选择':row.choice?'已预选':'需选择'}</strong>
      <pre>{JSON.stringify({基线:row.before??'无',本机:row.mine??(row.before?'删除':'无'),仓库:row.theirs??(row.before?'删除':'无')},null,2)}</pre>
      {(['local','remote'] as const).map(side=><button key={side} aria-pressed={(selected.get(row.id)??row.choice)===side}
        onClick={()=>{warn('');choose(new Map(selected).set(row.id,side))}}>{side==='local'?'采用本机':'采用仓库'}</button>)}
    </div>)}
    <button className="primary" disabled={model.busy || !!model.warning} onClick={()=>{
      try { void model.edit(merge(rows,selected),latest);preview() } catch (err) {warn((err as Error).message)}
    }}>应用选择并重新预览</button>
    {error && <p role="alert">{error}</p>}
  </div>
}

export function Manager({zone,model,data,review,reviewed}:{zone?:string,model:Drafts,data:Catalog,review:boolean,reviewed:()=>void}) {
  const {draft,warning,message,busy,ready,dirty,latest,enabled}=model
  const [view,mode]=useState<'public'|'draft'|'edit'>('public')
  const [snapshot,freeze]=useState<Draft>()
  const current=model.online??data
  const canPublish=!!draft && enabled && dirty && !draft.target && !draft.sending && !warning && !latest
  useEffect(()=>{
    if (review && draft) {
      mode('draft')
      if (canPublish) freeze(draft)
      reviewed()
    }
  },[review,draft])
  const editing=view==='edit' && !!draft && !latest
  return <>
    <section className="panel manager" aria-label="收藏管理">
      <div className="row">
        <h2>收藏管理</h2>
        <div className="row">
          <button aria-pressed={view==='public'} onClick={()=>mode('public')}>公开预览</button>
          {draft && <button aria-pressed={view==='draft'} onClick={()=>mode('draft')}>草稿预览</button>}
          <button disabled={!ready||busy||!!latest} aria-pressed={!!editing}
            onClick={async()=>{if(await model.open(current)) mode('edit')}}>编辑收藏</button>
        </div>
      </div>
      {!model.connected && <p>本机演示使用示例基线，无法提交到仓库。</p>}
      {warning && <div role="alert" className="conflict sort-warning">{warning}<button onClick={model.retry}>重试保存</button></div>}
      {message && <p aria-live="polite">{message}</p>}
      {draft && <>
        {model.connected && !enabled && ready && <p>仓库只读。可编辑和预览本机草稿，暂不支持发布。</p>}
        {model.connected && !draft.target && !draft.sending && <div>
          <button disabled={!ready||busy} onClick={model.verifyBase}>核对线上版本</button>
          <span aria-live="polite">{model.verification}</span>
        </div>}
        {draft.target && !message && <p>已提交，部署待核对。</p>}
        <p>基线 {draft.base.blobSha.slice(0,8)} · {same(current,draft.base.catalog)?'与公开内容一致':'与公开内容不同'}
          {dirty && !warning && !busy && !draft.sending && <>
            {' · 仅存于本机，尚未发布 · 修订 '+draft.revision}
            {zone && <> · <time dateTime={new Date(draft.updated).toISOString()}>
              {new Date(draft.updated).toLocaleString('zh-CN',{timeZone:zone,timeZoneName:'short'})}
            </time></>}
          </>}</p>
        {(draft.target || draft.sending) && <div> {draft.target?.commitSha.slice(0,8)??'上次提交结果待核对'}
          <button disabled={busy || !!warning} onClick={model.check}>核对状态</button>
          {model.run && <a target="_blank" rel="noreferrer" href={'https://github.com/'+repo+'/actions/runs/'+model.run}>在 Actions 查看并重跑</a>}
        </div>}
        {!same(current,draft.base.catalog) && <details>
          <summary>查看公开内容与仓库基线的差异</summary>
          <Difference base={current} work={draft.base.catalog}/>
        </details>}
        {dirty && <Difference base={draft.base.catalog} work={draft.work}/>}
        {latest==='pending' ? <div role="status">旧版已被拒绝，草稿已保留。请核对仓库新版。
          <button disabled={!ready || busy || !!warning} onClick={model.check}>核对状态</button>
        </div> : ready && latest && <Resolve key={latest.blobSha} latest={latest} model={model} preview={()=>mode('draft')}/>}
        <div className="row actions">
          {(dirty || latest) && !draft.sending && <button disabled={busy} onClick={async()=>{
            if (confirm('放弃本机未提交的收藏改动？') && await model.discard()) mode('public')
          }}>放弃草稿</button>}
          {canPublish && <button className="primary" disabled={busy} onClick={()=>freeze(draft)}>发布更新</button>}
        </div>
        {(editing || dirty) && <small>仅在可信的个人浏览器保存。清除浏览器数据会丢失草稿。</small>}
        {editing && <Editor model={model}/>}
      </>}
    </section>
    {!editing && <Collection key={view} data={draft && view!=='public'?draft.work:current} route="#/" owner/>}
    {snapshot && <Modal title="核对公开内容" close={()=>freeze(undefined)}>
      <p>提交到公开仓库后即可被查看。请检查完整网址及所有公开字段。</p>
      <Difference base={snapshot.base.catalog} work={snapshot.work}/>
      <pre>{JSON.stringify(snapshot.work,null,2)}</pre>
      <div className="row actions">
        <button onClick={()=>freeze(undefined)}>取消</button>
        <button className="primary" disabled={!canPublish||snapshot!==draft||busy}
          onClick={()=>{freeze(undefined);void model.publish(snapshot)}}>确认发布</button>
      </div>
    </Modal>}
  </>
}
