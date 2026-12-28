import {useContext,useLayoutEffect,useRef,useState} from 'react'
import {FolderOpen,Tags,X} from 'lucide-react'
import {DirtyContext} from './Draft'
import type {Row} from './model'
import {normalizeTags,type Note} from './noteModel'
import type {NotePatch} from './repository'

type Projects=Row<'projects'>[]
export function projectName(project:Projects[number]) {
  return project.fields.name+(project.fields.archived_at?'（已归档）':'')
}

export function LinkSummary({fields,projects}:{fields:Note['fields'],projects:Projects}) {
  const project=projects.find(p=>p.id===fields.project_id)
  const tags=fields.tags??[]
  return <>
    <FolderOpen/><span>{project?projectName(project):fields.project_id?'课题不可用':'未关联'}</span>
    <Tags/><span>{tags.length?tags.join(' · '):'添加标签'}</span>
  </>
}

export function NoteLinks({note,projects,options,stale,close}:{
  note:Note,projects:Projects,options:string[],stale:boolean,close:(changes?:NotePatch)=>void
}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const [project,choose]=useState(note.fields.project_id??'')
  const [tags,setTags]=useState(note.fields.tags??[])
  const [input,setInput]=useState('')
  const mark=useContext(DirtyContext)
  const values=normalizeTags([...tags,...input.split(/[,，]/)])
  const changes:NotePatch={}
  if(project!==(note.fields.project_id??'')) changes.project_id=project||null
  if(JSON.stringify(values)!==JSON.stringify(note.fields.tags??[])) changes.tags=values
  const dirty=!!Object.keys(changes).length
  const invalid=!!changes.project_id&&!projects.some(p=>p.id===project&&!p.fields.archived_at)
  useLayoutEffect(()=>{
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  useLayoutEffect(()=>{
    if(!dirty) return
    const id=Symbol()
    mark(id,true)
    return ()=>mark(id,false)
  },[dirty,mark])
  const suggestions=options.filter(t=>!values.includes(t))
  return <dialog className="editor note-links" aria-label="课题与标签" ref={dialog}
    onCancel={e=>{e.preventDefault();close()}}>
    <div className="row"><h2>课题与标签</h2><button aria-label="关闭" onClick={()=>close()}><X size={19}/></button></div>
    <form className="edit-fields" onSubmit={e=>{
      e.preventDefault()
      if(dirty&&!stale&&!invalid) close(changes)
    }}>
      <label>关联课题<select value={project} onChange={e=>choose(e.target.value)}>
        <option value="">未关联</option>
        {projects.filter(p=>!p.fields.archived_at||p.id===project).map(p=>
          <option key={p.id} value={p.id} disabled={!!p.fields.archived_at}>{projectName(p)}</option>)}
      </select></label>
      <label>标签<input value={input} placeholder="输入标签，按回车或用逗号分隔" onChange={e=>setInput(e.target.value)}
        onKeyDown={e=>{
          if(e.key==='Enter'&&!e.nativeEvent.isComposing) {e.preventDefault();setTags(values);setInput('')}
        }}/></label>
      <div className="note-chips">{tags.map(tag=>
        <button key={tag} type="button" aria-label={'移除标签 '+tag} onClick={()=>setTags(tags.filter(t=>t!==tag))}>
          {tag}<X size={14}/>
        </button>)}</div>
      {!!suggestions.length&&<><small>已有标签</small><div className="note-chips suggestions">{suggestions.map(tag=>
        <button type="button" key={tag} onClick={()=>setTags([...tags,tag])}>{tag}</button>)}</div></>}
      {stale&&<p role="alert">便签已变化，请关闭后重新核对课题与标签。</p>}
      {invalid&&<p role="alert">所选课题已不可用，请重新选择。</p>}
      <div className="row actions"><button type="button" onClick={()=>close()}>取消</button>
        <button className="primary" disabled={!dirty||invalid||stale}>保存分类</button></div>
    </form>
  </dialog>
}
