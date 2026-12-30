import {memo,useEffect,useEffectEvent,useLayoutEffect,useMemo,useRef,useState,type KeyboardEvent} from 'react'
import {ChevronRight,Pin,Plus,Search,StickyNote,X} from 'lucide-react'
import {Editor,type Selection} from './Editor'
import {NoteLinks,projectName} from './NoteLinks'
import {activeProject,noteTask,type Note,filterNotes,groups,indexNotes,recentNotes,type Preview} from './noteModel'
import {NoteEditor,NoteFeedback,UndoBar,saveHint} from './NoteEditor'
import {useNote,type NoteState} from './useNote'
import type {Workflow} from './useWorkflow'

function saveShortcut(e:KeyboardEvent,n:NoteState) {
  if(e.key!=='Enter'||(!e.ctrlKey&&!e.metaKey)||e.altKey||e.shiftKey||e.nativeEvent.isComposing||
    n.composing||!(e.target instanceof HTMLTextAreaElement)) return
  e.preventDefault()
  n.saveNow()
}

export function QuickNote({flow,readNote}:{flow:Workflow,readNote:(id?:string)=>void}) {
  const n=useNote(flow,flow.data.notes,true)
  const input=useRef<HTMLTextAreaElement>(null)
  const recent=useMemo(()=>recentNotes(flow.data.notes,flow.today,flow.zone),[flow.data.notes,flow.today,flow.zone])
  useEffect(()=>{
    if(!n.arrived) return
    if(n.arrived.kind==='all') readNote(n.arrived.id??(n.base.version?n.base.id:undefined))
    else input.current?.focus()
    n.arrive(undefined)
  },[n.arrived])
  return <section className="panel notes quick-note" onKeyDown={e=>saveShortcut(e,n)}>
    <div className="row"><h2><StickyNote/>快速便签</h2>
      <a className="more" href="#/notes" onClick={e=>{
        if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey) return
        e.preventDefault()
        n.choose({kind:'all'})
      }}>全部便签<ChevronRight/></a>
    </div>
    <textarea ref={input} rows={3} aria-label="便签正文" placeholder="记下想法，停笔后自动保存…"
      title={saveHint} aria-keyshortcuts="Control+Enter Meta+Enter"
      value={n.text} readOnly={n.locked} onChange={e=>n.edit(e.target.value)}
      onCompositionStart={()=>n.compose(true)} onCompositionEnd={()=>n.compose(false)}/>
    <UndoBar note={n} home/>
    <div className="row actions">
      <div className="sync" title={saveHint} aria-live="polite">{n.status}<NoteFeedback note={n}/></div>
      {!n.status&&!n.notice&&!n.target&&<span className="quick-save-hint">Ctrl / ⌘ + Enter 保存</span>}
      {!!n.base.version&&<button className="danger" disabled={!!n.saving||n.issue||!!n.failed||n.cleared||n.undo.pending} onClick={n.erase}>删除便签</button>}
      <button className="link" onClick={()=>n.choose({kind:'new'})}><Plus/>新建便签</button>
    </div>
    {!!recent.length&&<div className="recent-notes" role="group" aria-label="最近修改的便签">
      <h3>最近修改</h3>
      {recent.map(({row,title,label,summary})=>
        <button key={row.id} onClick={()=>n.choose({kind:'all',id:row.id})} title={summary||title}>
          {row.fields.is_pinned&&<Pin aria-label="已置顶" fill="currentColor"/>}
          <span className="truncate">{title}</span>
          <time dateTime={row.updated_at}>{label}</time><ChevronRight/>
        </button>)}
    </div>}
  </section>
}

function highlight(text:string,term:string) {
  if(!term) return text
  const lower=text.toLowerCase(),needle=term.toLowerCase()
  const result=[]
  let start=0,at=lower.indexOf(needle)
  while(at!==-1) {
    result.push(text.slice(start,at),<mark key={at}>{text.slice(at,at+term.length)}</mark>)
    start=at+term.length
    at=lower.indexOf(needle,start)
  }
  return [...result,text.slice(start)]
}

const List=memo(function List({items,term,selected}:{items:Preview[],term:string,selected:string}) {
  const focus=items.some(i=>i.row.id===selected)?selected:items[0]?.row.id
  return items.map(({row,group,title,summary,label},i)=><div key={row.id}>
    {group!==items[i-1]?.group&&<h3>{group===0&&<Pin/>}{groups[group]}</h3>}
    <button data-id={row.id} tabIndex={row.id===focus?0:-1} aria-pressed={row.id===selected}>
      <span>{highlight(title,term)}</span>
      <time dateTime={row.updated_at}>{label}</time>
      {summary&&<small>{highlight(summary,term)}</small>}
    </button>
  </div>)
})

export function Notes({flow,entry,consumed}:{flow:Workflow,entry?:string,consumed:()=>void}) {
  const items=useMemo(()=>indexNotes(flow.data.notes,flow.today,flow.zone),[flow.data.notes,flow.today,flow.zone])
  const rows=useMemo(()=>items.map(i=>i.row),[items])
  const n=useNote(flow,rows,false,entry)
  useLayoutEffect(()=>{if(entry) consumed()},[])
  const [query,setQuery]=useState('')
  const [project,setProject]=useState('')
  const [tag,setTag]=useState('')
  const [classify,setClassify]=useState<Note>()
  const [task,setTask]=useState<Selection>()
  const projects=flow.data.projects
  useLayoutEffect(()=>{
    if(project&&project!=='none'&&!projects.some(p=>p.id===project)) setProject('')
  },[project,projects])
  const tags=useMemo(()=>[...new Set(rows.flatMap(r=>r.fields.tags??[]))].sort((a,b)=>a.localeCompare(b,'zh')),[rows])
  const term=query.trim()
  const filtering=!!(term||project||tag)
  const matches=useMemo(()=>filterNotes(items,term,project,tag),[items,term,project,tag])
  const [detail,show]=useState(()=>entry?!!n.base.version:!!history.state?.noteDetail)
  const [compact,narrow]=useState(false)
  const root=useRef<HTMLElement>(null)
  const list=useRef<HTMLDivElement>(null)
  const search=useRef<HTMLInputElement>(null)
  const create=useRef<HTMLButtonElement>(null)
  const original=useRef(0)
  const position=useRef(0)
  const restore=useRef(false)
  const focus=useRef<'new'|'list'|null>(null)
  const selected=n.base.id
  const active=()=>list.current?.querySelector<HTMLButtonElement>('button[aria-pressed=true]')
  const onPop=useEffectEvent(()=>{
    if(location.hash!=='#/notes'||history.state?.noteDetail||!detail) return
    if(n.dirty) history.pushState({noteDetail:true},'')
    n.choose({kind:'back'})
  })
  useLayoutEffect(()=>{
    const el=root.current!
    const size=()=>{
      if(el.clientWidth<760&&el.querySelector('.note-editor')?.contains(document.activeElement)) show(true)
      narrow(el.clientWidth<760)
      const viewport=window.visualViewport
      const height=viewport?viewport.height+viewport.offsetTop:innerHeight
      el.style.setProperty('--available',Math.max(190,height-el.getBoundingClientRect().top-(innerWidth<=800?10:20))+'px')
    }
    // 读取错误横幅会改变父容器高度，下一帧再调整工作区，避免在同一轮观察中递归布局。
    let frame=0
    const observer=new ResizeObserver(()=>{
      cancelAnimationFrame(frame)
      frame=requestAnimationFrame(size)
    })
    observer.observe(el.parentElement!)
    size()
    window.visualViewport?.addEventListener('resize',size)
    window.addEventListener('resize',size)
    window.addEventListener('popstate',onPop)
    return ()=>{
      observer.disconnect()
      cancelAnimationFrame(frame)
      window.visualViewport?.removeEventListener('resize',size)
      window.removeEventListener('resize',size)
      window.removeEventListener('popstate',onPop)
    }
  },[])
  useLayoutEffect(()=>{
    if(!compact||!detail||history.state?.noteDetail) return
    history.pushState({noteDetail:true},'')
  },[compact,detail])
  useLayoutEffect(()=>{
    if(!n.arrived) return
    const kind=n.arrived.kind
    if(kind==='back') {
      show(false)
      if(history.state?.noteDetail) history.back()
      focus.current='list'
    } else {
      if(kind==='new') {
        setQuery('')
        setProject('')
        setTag('')
        position.current=0
        focus.current='new'
      }
      show(true)
    }
    n.arrive(undefined)
  },[n.arrived])
  useLayoutEffect(()=>{
    if(n.arrived) return
    if(focus.current==='list') {
      list.current!.scrollTop=position.current
      const button=active()
      const destination=button??create.current
      destination?.focus({preventScroll:true})
      button?.scrollIntoView({block:'nearest'})
    }
    if(focus.current==='new') root.current?.querySelector<HTMLTextAreaElement>('.note-heading')?.focus()
    focus.current=null
  },[detail,n.arrived,n.generation])
  useLayoutEffect(()=>{
    if(!list.current) return
    list.current.scrollTop=restore.current?original.current:0
    restore.current=false
  },[term,project,tag])
  useLayoutEffect(()=>{
    if(!compact&&n.base.version) active()?.scrollIntoView({block:'nearest'})
  },[selected,n.base.version])
  useEffect(()=>{
    if(!['已复制','任务已创建，原便签已保留'].includes(n.notice)) return
    const timer=setTimeout(()=>n.notify(''),2000)
    return ()=>clearTimeout(timer)
  },[n.notice])
  function filter(value:string,nextProject=project,nextTag=tag) {
    const next=!!(value.trim()||nextProject||nextTag)
    if(!filtering&&next) original.current=list.current!.scrollTop
    restore.current=filtering&&!next
    setQuery(value)
    setProject(nextProject)
    setTag(nextTag)
  }
  function clear() {filter('','','');search.current?.focus()}
  function choose(id?:string) {
    position.current=list.current!.scrollTop
    n.choose(id?{kind:'select',id}:{kind:'new'})
  }
  return <><section ref={root} className="panel notes notebook" data-compact={compact} data-detail={detail}
    onKeyDown={e=>{
      if(e.nativeEvent.isComposing||n.composing||e.target instanceof HTMLSelectElement) return
      saveShortcut(e,n)
      if(e.key==='Escape'&&(query||filtering)) clear()
    }}>
    <div className="note-browser" onKeyDown={e=>{
      if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&!e.nativeEvent.isComposing&&
          !n.composing&&e.target!==search.current) {
        e.preventDefault()
        search.current?.focus()
      }
    }}>
      <div className="note-top">
        <h2>便签</h2><span aria-live="polite">{filtering?matches.length+' / ':''}{items.length}</span>
        <button className="primary" ref={create} aria-label="新建便签" onClick={()=>choose()}><Plus/>新建</button>
      </div>
      <div className="note-search">
        <Search/><input aria-label="搜索便签" aria-keyshortcuts="/" title="在便签列表中按 / 搜索" ref={search} placeholder="搜索便签" autoComplete="off"
          value={query} onChange={e=>filter(e.target.value)}/>
        {query?<button aria-label="清除搜索" onClick={()=>{filter('');search.current?.focus()}}><X/></button>:<kbd aria-hidden="true">/</kbd>}
      </div>
      <div className="note-filters">
        <select aria-label="按课题筛选" value={project} onChange={e=>filter(query,e.target.value)}>
          <option value="">全部课题</option><option value="none">未关联</option>
          {projects.map(p=><option key={p.id} value={p.id}>{projectName(p)}</option>)}
        </select>
        <select aria-label="按标签筛选" value={tag} onChange={e=>filter(query,project,e.target.value)}>
          <option value="">全部标签</option>
          {tag&&!tags.includes(tag)&&<option value={tag}>{tag}</option>}
          {tags.map(t=><option key={t} value={t}>{t}</option>)}
        </select>
        {(project||tag)&&<button aria-label="清除筛选" title="清除筛选" onClick={clear}><X/></button>}
      </div>
      {compact&&!detail&&<>
        <UndoBar note={n}/>
        {n.notice&&<div role="status" className="note-notice">{n.notice}</div>}
      </>}
      <div className="note-list" ref={list} onClick={e=>{
        const id=(e.target as Element).closest('button')?.dataset.id
        if(id) choose(id)
      }} onKeyDown={e=>{
        if(!['ArrowUp','ArrowDown'].includes(e.key)||e.nativeEvent.isComposing||n.composing) return
        e.preventDefault()
        const buttons=Array.from(e.currentTarget.querySelectorAll('button'))
        buttons[buttons.indexOf(e.target as HTMLButtonElement)+(e.key==='ArrowDown'?1:-1)]?.focus()
      }}>
        <List items={matches} term={term} selected={selected}/>
      </div>
      {!matches.length&&<div className="note-empty">{filtering?<>没有匹配的便签<button className="link" onClick={clear}>{project||tag?'重置全部':'清除搜索'}</button></>:
        <>还没有便签，直接写下第一条</>}</div>}
    </div>
    <NoteEditor note={n} visible={!compact||detail} zone={flow.zone} back={()=>n.choose({kind:'back'})}
      projects={projects} classify={()=>setClassify(n.base)}
      convert={source=>setTask({row:noteTask(source,flow.today,activeProject(n.base.fields.project_id,projects))})}
      outside={filtering&&!!n.base.version&&!matches.some(i=>i.row.id===selected)}/>
  </section>
    {classify&&<NoteLinks note={classify} projects={projects} options={tags}
      stale={classify.id!==n.base.id||classify.version!==n.base.version||n.issue||!!n.failed}
      close={changes=>{setClassify(undefined);if(changes) n.setPatch(changes)}}/>}
    {task&&<Editor flow={flow} selection={task} close={saved=>{
      setTask(undefined)
      if(saved) n.notify('任务已创建，原便签已保留')
    }}/>}
  </>
}
