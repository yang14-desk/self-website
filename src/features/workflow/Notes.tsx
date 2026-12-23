import { useEffect, useRef } from 'react'
import { ChevronRight, StickyNote } from 'lucide-react'
import { fresh, type Row } from './model'
import { useDraft } from './Draft'
import type { Workflow } from './useWorkflow'

const blank=()=>fresh('notes',{body:''})

export function Notes({flow,home}:{flow:Workflow,home:boolean}) {
  const {draft,edit,replace,phase,save,feedback,dirty,issue,saving}=useDraft(flow,blank)
  const input=useRef<HTMLTextAreaElement>(null)
  const current=flow.data.notes.find(n=>n.id===draft.id)
  // 未编辑的便签跟随远端。输入中只更新列表，保留当前版本用于冲突检测。
  useEffect(()=>{
    if (!dirty && draft.version && current?.version!==draft.version) replace(current??blank())
  },[current,draft,dirty])
  useEffect(()=>{
    if (phase!=='dirty' || issue || (!draft.version && !draft.fields.body.trim())) return
    const timer=setTimeout(()=>void save(),1000)
    return ()=>clearTimeout(timer)
  },[draft,phase,issue])
  function choose(row:Row<'notes'>) {
    if (saving || (dirty && !confirm('放弃尚未保存的便签内容？'))) return
    replace(row)
    input.current?.focus()
  }
  return <section className="panel notes">
    <div className="row">
      <h2><StickyNote/>{home?'快速便签':'便签'}</h2>
      {home && <a className="more" href="#/notes">全部便签<ChevronRight/></a>}
    </div>
    <textarea ref={input} rows={home?3:8} aria-label="便签正文" placeholder="记下想法，停笔后自动保存…"
      value={draft.fields.body} onChange={e=>{
        const body=e.target.value
        if (!draft.version && !body && !saving && !issue && phase!=='failed') replace(blank())
        else edit({body})
      }}/>
    {feedback}
    <div className="row actions">
      {!!draft.version && <button className="danger" disabled={saving||issue}
        onClick={()=>{if (confirm('确认删除这条便签及当前修改？')) void save(true)}}>删除便签</button>}
      <button className="link" disabled={saving} onClick={()=>choose(blank())}>新建便签</button>
    </div>
    {!home && <div className="note-list">
      {flow.data.notes.map(n=><button key={n.id} disabled={saving} aria-pressed={n.id===draft.id}
        onClick={()=>choose(n)}>
        <span className="truncate">{n.fields.body.split(/\r?\n/,1)[0]||'空白首行'}</span>
        <time>{new Date(n.updated_at).toLocaleString('zh-CN',{timeZone:flow.zone})}</time>
      </button>)}
    </div>}
  </section>
}
