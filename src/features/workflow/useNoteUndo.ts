import {useContext,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {DirtyContext} from './Draft'
import {fresh} from './model'
import {activeProject,type Note} from './noteModel'
import type {Workflow} from './useWorkflow'

type Recovery=
  | {phase:'ready',draft:Note,until:number}
  | {phase:'saving'|'failed',draft:Note}
  | {phase:'done',id:string,detached:boolean}

// 与当前编辑稿独立。恢复期间即使已开始写另一条，也不会替换编辑框。
export function useNoteUndo(flow:Workflow) {
  const [item,setItem]=useState<Recovery>()
  const busy=useRef(false)
  const mark=useContext(DirtyContext)
  const pending=item?.phase==='saving'||item?.phase==='failed'
  useLayoutEffect(()=>{
    if(!pending) return
    const key=Symbol()
    mark(key,true)
    return ()=>mark(key,false)
  },[mark,pending])
  useEffect(()=>{
    if(!item||item.phase==='saving'||item.phase==='failed') return
    const delay=item.phase==='ready'?item.until-Date.now():3500
    const timer=setTimeout(()=>setItem(current=>current===item?undefined:current),delay)
    return ()=>clearTimeout(timer)
  },[item])

  function remember({body,is_pinned,tags,project_id}:Note['fields']) {
    const draft=fresh('notes',{body,is_pinned:!!is_pinned,tags:tags??[],project_id:project_id??null})
    setItem({phase:'ready',draft,until:Date.now()+10000})
  }
  function dismiss() {
    if(!busy.current) setItem(undefined)
  }
  async function restore() {
    if(!item||busy.current||flow.session.aborted||item.phase==='done'||item.phase==='saving') return
    if(item.phase==='ready'&&Date.now()>=item.until) {dismiss();return}
    const {draft}=item
    busy.current=true
    setItem({phase:'saving',draft})
    try {
      const project_id=activeProject(draft.fields.project_id,flow.data.projects)
      const result=await flow.save({...draft,fields:{...draft.fields,project_id}})
      if(flow.session.aborted) return
      if(result.status==='saved'&&result.row.id===draft.id) setItem({phase:'done',id:draft.id,detached:!!draft.fields.project_id&&!project_id})
      else setItem({phase:'failed',draft})
    } catch {
      if(!flow.session.aborted) setItem({phase:'failed',draft})
    } finally {busy.current=false}
  }
  return {item,remember,restore,dismiss,pending}
}
