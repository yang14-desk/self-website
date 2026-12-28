import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {LinkSummary,projectName} from './NoteLinks'
import type {Row} from './model'
import {ListPlus,ChevronLeft,Cloud,CloudCheck,Copy,Ellipsis,Pin,Trash2,Undo2,X} from 'lucide-react'
import {joinNote,noteLength,noteTime,splitNote} from './noteModel'
import type {NoteState} from './useNote'

export const saveHint='立即保存 · Ctrl + Enter 或 ⌘ + Enter'

export function UndoBar({note:n,home=false}:{note:NoteState,home?:boolean}) {
  const {item,restore,dismiss}=n.undo
  if(!item) return null
  const failed=item.phase==='failed'
  return <div className="undo-note" role={failed?'alert':'status'}>
    {item.phase==='ready'?<>
      <span>便签已删除，10 秒内可撤销<small>撤销将恢复为新便签</small></span>
      <button onClick={restore}><Undo2/>撤销</button>
    </>:item.phase==='saving'?<span>正在恢复为新便签…</span>:item.phase==='done'?<>
      <span>已恢复为新便签{item.detached&&<small>已归档或不可用的课题未关联</small>}</span>
      <button onClick={()=>n.choose({kind:home?'all':'select',id:item.id})}>查看</button>
    </>:<>
      <span>恢复未确认，恢复稿已保留</span>
      <button onClick={restore}>重试恢复</button>
      <button onClick={()=>{if(confirm('放弃本页的恢复稿？')) dismiss()}}>放弃恢复</button>
    </>}
    {(item.phase==='ready'||item.phase==='done')&&<button className="undo-close" aria-label="关闭恢复提示" onClick={dismiss}><X/></button>}
  </div>
}

export function NoteFeedback({note:n,projects=[]}:{note:NoteState,projects?:Row<'projects'>[]}) {
  const project=projects.find(p=>p.id===n.current?.fields.project_id)
  if(n.issue) return <div className="conflict" role="alert">
    {n.current?<>远端有新版本{n.current.fields.is_pinned?'（置顶）':''}，本页输入已保留。
      {projects.length>0&&<div>远端课题与标签　{project?projectName(project):'未关联'} · {n.current.fields.tags?.join('、')||'无标签'}</div>}
      <pre>{n.current.fields.body}</pre>
      <button onClick={n.discard}>加载新版</button>
      <button onClick={n.reapply}>重新应用本页修改</button>
    </>:<>远端已删除，本页输入已保留。<button onClick={n.discard}>放弃本页输入</button></>}
    <button onClick={n.duplicate}>保留为新副本</button>
  </div>
  if(n.failed) return <div role="alert" className="note-warning">
    {n.failed==='delete'?'删除未确认':n.failed==='links'?(n.patch?.is_pinned!==undefined?'置顶操作未确认':'分类保存未确认'):'保存失败'}，本页输入已保留。
    <button onClick={n.again}>重试</button>
    <button onClick={n.resume}>继续编辑</button>
    <button onClick={()=>{if(confirm('放弃本页尚未确认的修改？')) n.discard()}}>放弃修改</button>
  </div>
  if(n.cleared&&!n.saving&&!n.locked&&!n.composing) return <div role="alert" className="note-warning">
    内容已清空<button onClick={n.discard}>恢复原文</button>
    <button onClick={n.allowEmpty}>保存为空</button><button disabled={n.undo.pending} onClick={n.erase}>删除便签</button>
  </div>
  if(n.target) return <div className="note-warning">正在保存，完成后切换<button onClick={()=>n.choose()}>取消切换</button></div>
  return n.notice?<div role="status" className="note-notice">{n.notice}</div>:null
}

function Tools({note:n,back}:{note:NoteState,back:()=>void}) {
  const [menu,toggle]=useState(false)
  const popup=useRef<HTMLDivElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  useEffect(()=>{
    if(!menu) return
    function outside(e:Event) {if(!popup.current?.contains(e.target as Node)) toggle(false)}
    function escape(e:KeyboardEvent) {
      if(e.key==='Escape'&&!e.isComposing) {
        e.stopPropagation()
        toggle(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('focusin',outside)
    document.addEventListener('keydown',escape,true)
    return ()=>{
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('focusin',outside)
      document.removeEventListener('keydown',escape,true)
    }
  },[menu])
  async function copy() {
    try {
      await navigator.clipboard.writeText(n.text)
      n.notify('已复制')
    } catch {n.notify('无法访问剪贴板，请手动选择文本复制。')}
  }
  const pinned=!!n.base.fields.is_pinned
  const name=pinned?'取消置顶':'置顶'
  const disabled=!n.base.version||n.issue||!!n.failed||n.locked||n.composing||!!n.patch||n.cleared
  return <div className="note-tools">
    <button className="note-back" onClick={back}><ChevronLeft/>返回便签</button>
    <div className="note-state" title={saveHint} aria-live="polite">
      {n.status==='已同步'?<CloudCheck/>:<Cloud/>}
      <span className="sync">{n.status||'输入后自动保存'}</span>
    </div>
    <button aria-label={name} title={name} disabled={disabled} aria-pressed={pinned} onClick={n.pin}>
      <Pin fill={pinned?'currentColor':'none'}/></button>
    <button aria-label="复制全文" title="复制全文" onClick={copy}><Copy/></button>
    {n.base.version>0&&<div ref={popup} className="note-menu">
      <button ref={trigger} aria-label="更多" title="更多" aria-expanded={menu}
        onClick={()=>toggle(!menu)}><Ellipsis/></button>
      {menu&&<button className="note-remove" disabled={disabled||n.undo.pending} onClick={()=>{toggle(false);n.erase()}}>
        <Trash2/>删除便签</button>}
    </div>}
  </div>
}

// 标题与正文只在打开时拆分。确认保存不会重新挂载输入框或移动光标。
function Paper({note:n,zone}:{note:NoteState,zone:string}) {
  const [parts,setParts]=useState(()=>splitNote(n.text))
  const head=useRef<HTMLTextAreaElement>(null)
  const body=useRef<HTMLTextAreaElement>(null)
  const caret=useRef<{title:boolean,offset:number}|null>(null)
  const {title,separator}=parts
  useLayoutEffect(()=>{
    if(CSS.supports('field-sizing','content')) return
    function fit() {
      for(const input of [head.current,body.current]) if(input) {
        input.style.height='auto'
        input.style.height=input.scrollHeight+'px'
      }
    }
    fit()
    const observer=new ResizeObserver(fit)
    observer.observe(head.current!.parentElement!)
    return ()=>observer.disconnect()
  },[parts])
  function update(next:typeof parts) {
    setParts(next)
    n.edit(joinNote(next))
  }
  useLayoutEffect(()=>{
    if(!caret.current) return
    const {title,offset}=caret.current
    caret.current=null
    const input=title?head.current:body.current
    input?.focus()
    input?.setSelectionRange(offset,offset)
  },[parts])
  function heading(value:string,offset:number) {
    const line=value.indexOf('\n')
    if(line<0) return update({...parts,title:value})
    const rest=value.slice(line+1)
    caret.current={title:false,offset:Math.max(0,offset-line-1)}
    update({...parts,title:value.slice(0,line),separator:'\n',body:rest+separator+parts.body})
  }
  return <div className="note-paper" onCompositionStart={()=>n.compose(true)} onCompositionEnd={()=>n.compose(false)}>
    <textarea title={saveHint} aria-keyshortcuts="Control+Enter Meta+Enter" className="note-heading" aria-label="便签标题" placeholder="标题" rows={1} ref={head}
      readOnly={n.locked} value={title}
      onChange={e=>heading(e.target.value,e.target.selectionStart)}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing||n.composing||n.locked) return
        const el=e.currentTarget
        if(e.key==='ArrowDown'&&el.selectionStart===title.length&&!e.shiftKey) {
          e.preventDefault()
          body.current?.focus()
          body.current?.setSelectionRange(0,0)
        }
      }}/>
    {n.base.updated_at&&<time dateTime={n.base.updated_at}>{noteTime(zone,n.base.updated_at)}</time>}
    <textarea title={saveHint} aria-keyshortcuts="Control+Enter Meta+Enter" aria-label="便签正文" ref={body} rows={3} placeholder="写下想法…" readOnly={n.locked}
      value={parts.body} onChange={e=>update({...parts,separator:separator||'\n',body:e.target.value})}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing||n.composing||n.locked||e.shiftKey||e.currentTarget.selectionEnd!==0) return
        if(e.key==='Backspace'||e.key==='ArrowUp') {
          e.preventDefault()
          if(e.key==='Backspace'&&separator) {
            const next=splitNote(title+parts.body)
            caret.current={title:true,offset:title.length}
            update({...next,prefix:parts.prefix+next.prefix})
          } else {
            head.current?.focus()
            head.current?.setSelectionRange(title.length,title.length)
          }
        }
      }}/>
  </div>
}

export function NoteEditor({note:n,zone,back,outside,visible,projects,classify,convert}:{
  note:NoteState,zone:string,visible:boolean,back:()=>void,outside:boolean,
  projects:Row<'projects'>[],classify:()=>void,convert:(source:string)=>void
}) {
  const [selection,select]=useState({generation:0,value:''})
  const paper=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    const el=paper.current!
    const selected=(e:Event)=>{if(e.target===document.activeElement) capture(e.target)}
    el.addEventListener('select',selected)
    return ()=>el.removeEventListener('select',selected)
  },[n.generation])
  const excerpt=selection.generation===n.generation?selection.value:''
  function capture(target:EventTarget|null) {
    if(target instanceof HTMLTextAreaElement) {
      select({generation:n.generation,value:target.value.slice(target.selectionStart,target.selectionEnd)})
    }
  }
  const count=noteLength(n.text)
  return <div className="note-editor">
    <Tools key={n.base.id} note={n} back={back}/>
    <div className="note-organize">
      <button className="note-summary" aria-label="编辑课题与标签" title={n.base.version?'编辑课题与标签':'首次保存后可编辑课题与标签'}
        disabled={!n.base.version||n.dirty||!!n.target}
        onClick={classify}>
        <LinkSummary fields={{...n.base.fields,...n.patch}} projects={projects}/>
      </button>
      <button className="note-convert" disabled={!(excerpt||n.text).trim()||n.composing||n.locked||!!n.target||!!n.patch}
        onClick={()=>convert(excerpt||n.text)}>
        <ListPlus/>{excerpt?'选段转任务':'整条转任务'}
      </button>
    </div>
    <div className="note-messages">
      {visible&&<UndoBar note={n}/>}
      <NoteFeedback note={n} projects={projects}/>
      {outside&&<div className="note-notice">当前便签不在搜索结果中</div>}
    </div>
    <div className="note-scroll" ref={paper} key={n.generation} onFocus={e=>capture(e.target)}
      onSelect={e=>capture(e.target)} onChange={e=>capture(e.target)}>
      <Paper note={n} zone={zone}/>
    </div>
    <div className="note-count">共 {count} 字</div>
  </div>
}
