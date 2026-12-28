import {useContext,useEffect,useEffectEvent,useLayoutEffect,useRef,useState} from 'react'
import {useNoteUndo} from './useNoteUndo'
import {DirtyContext} from './Draft'
import type {Workflow} from './useWorkflow'
import type {NotePatch} from './repository'
import {activeProject,blank,splitNote,type Note} from './noteModel'

type Destination={kind:'select',id:string}|{kind:'all',id?:string}|{kind:'new'|'back'|'delete'}
type Operation='body'|'links'|'delete'

export function useNote(flow:Workflow,rows:Note[],home:boolean,entry?:string) {
  const [base,setBase]=useState<Note>(()=>entry?rows.find(r=>r.id===entry)??blank():!home&&rows[0]||blank())
  const undo=useNoteUndo(flow)
  const removedHere=useRef(false)
  const [immediate,flush]=useState(false)
  const [text,setText]=useState(base.fields.body)
  const [generation,reset]=useState(0)
  const [target,request]=useState<Destination>()
  const [arrived,arrive]=useState<Destination>()
  const [patch,setPatch]=useState<NotePatch>()
  const [retry,retryWith]=useState<Operation>()
  const [saving,setSaving]=useState<Operation>()
  const [failed,setFailed]=useState<Operation>()
  const [conflicted,conflict]=useState(false)
  const [deleting,remove]=useState(false)
  const [allowEmpty,approve]=useState(false)
  const [composing,compose]=useState(false)
  const [notice,notify]=useState(()=>entry&&!base.version?'目标便签已删除，请从列表重新选择':'')
  const busy=useRef(false)
  const previous=useRef(rows)
  const mark=useContext(DirtyContext)
  const current=rows.find(n=>n.id===base.id)
  const changed=base.version?text!==base.fields.body:!!text.trim()||base.fields.is_pinned!==undefined
  const dirty=!!(changed||saving||failed||conflicted||patch||deleting||composing)
  const cleared=!!base.version&&changed&&!text.trim()&&!allowEmpty
  const remote=base.version>0&&current?.version!==base.version
  const issue=conflicted||(!retry&&!saving&&!failed&&remote&&dirty)
  const locked=deleting||failed==='delete'
  const status=issue?'版本冲突':failed?'保存失败':saving?'保存中…':dirty?'未同步':base.version?'已同步':''

  useLayoutEffect(()=>{
    if(!dirty) return
    const key=Symbol()
    mark(key,true)
    return ()=>mark(key,false)
  },[dirty,mark])

  function open(row:Note) {
    flush(false)
    retryWith(undefined)
    setBase(row)
    setText(row.fields.body)
    reset(n=>n+1)
    setPatch(undefined)
    setFailed(undefined)
    conflict(false)
    remove(false)
    approve(false)
    request(undefined)
  }
  function neighbour() {
    const old=previous.current
    const index=old.findIndex(r=>r.id===base.id)
    const near=[...old.slice(index+1),...old.slice(0,index).reverse()]
    const byId=new Map(rows.filter(r=>r.id!==base.id).map(r=>[r.id,r]))
    return home?blank():near.map(r=>byId.get(r.id)).find(Boolean)??byId.values().next().value??blank()
  }

  // 不在异步回调里执行跳转。每次确认以后，重新依据最新输入和最后一次选择决定下一步。
  const submit=useEffectEvent(async(op:Operation)=>{
    if(busy.current || flow.session.aborted || composing || issue || failed) return
    const row={...base,fields:{...base.fields,body:text}}
    busy.current=true
    setSaving(op)
    try {
      const result=await flow.save(row,op==='delete',undefined,op==='links'?patch:undefined)
      if(flow.session.aborted) return
      if(result.status==='conflict'||result.status==='missing') {
        request(undefined)
        remove(false)
        conflict(true)
      } else if(result.status==='deleted') {
        // 由下方快照变化处理选邻项。
        remove(false)
        setText(base.fields.body)
        removedHere.current=true
        undo.remember(base.fields)
      } else if(result.row?.table==='notes') {
        setBase(result.row)
        if(op==='links') setPatch(undefined)
        approve(false)
      }
    } catch {
      if(!flow.session.aborted) {
        request(undefined)
        flush(false)
        setFailed(op)
        remove(false)
      }
    } finally {
      busy.current=false
      if(!flow.session.aborted) setSaving(undefined)
    }
  })

  useEffect(()=>{
    if(saving||composing||failed||flow.session.aborted) return
    if(issue) {
      if(target) request(undefined)
      if(immediate) flush(false)
      if(!conflicted) conflict(true)
      return
    }
    if(remote&&!dirty&&!retry) {
      if(!current) {
        open(neighbour())
        notify(removedHere.current?'':'当前便签已在其他设备删除')
        removedHere.current=false
      } else open(current)
      return
    }
    previous.current=rows
    if(deleting||retry==='delete') {
      retryWith(undefined)
      void submit('delete')
      return
    }
    if(cleared) {if(immediate) flush(false);return}
    if(retry==='body'&&!base.version&&!changed) {retryWith(undefined);return}
    if(retry) {
      retryWith(undefined)
      void submit(retry)
      return
    }
    if(changed) {
      if(immediate||target||patch||allowEmpty) void submit('body')
      else {
        const timer=setTimeout(()=>void submit('body'),1000)
        return ()=>clearTimeout(timer)
      }
    } else if(immediate) flush(false)
    else if(patch) void submit('links')
    else if(target) navigate(target)
  },[rows,base,text,target,patch,saving,failed,issue,conflicted,remote,composing,deleting,retry,allowEmpty,immediate])

  function navigate(to:Destination) {
    // 等待中的选择按 ID 查最新快照，排序变化不影响选择。
    request(undefined)
    if(to.kind==='delete') {erase();return}
    if(to.kind==='select') {
      const next=rows.find(n=>n.id===to.id)
      if(!next) {notify('目标便签已删除，仍停留在当前便签');return}
      if(next.id!==base.id) open(next)
    }
    if(to.kind==='new') open(base.version?blank():base)
    arrive(to)
  }
  function choose(to?:Destination) {
    if(composing||locked||failed||issue) return
    notify('')
    // 干净稿在本次点击中完成切换，避免紧接着的输入命中即将卸载的旧编辑框。
    if(to&&!dirty&&!remote&&!retry&&(to.kind==='select'||to.kind==='new')) navigate(to)
    else request(to)
  }
  function saveNow() {
    if(!composing&&!locked&&!issue&&!cleared&&!failed) flush(true)
  }
  function edit(value:string) {
    notify('')
    setText(value)
    approve(false)
  }
  function erase() {
    if(!base.version||issue||failed||composing||deleting||undo.pending) return
    if(saving||patch||changed&&!cleared) {choose({kind:'delete'});return}
    const title=splitNote(text).title.trim()||splitNote(base.fields.body).title.trim()||'未命名便签'
    if(confirm('确认删除「'+title.slice(0,60)+'」'+(changed?'及当前修改':'')+'？')) {
      request(undefined)
      setPatch(undefined)
      undo.dismiss()
      remove(true)
    }
  }
  function again() {
    if(failed==='delete') remove(true)
    retryWith(failed)
    setFailed(undefined)
  }
  function resume() {
    setFailed(undefined)
    setPatch(undefined)
    request(undefined)
  }
  function reapply() {
    if(!current) return
    if(text===base.fields.body) {setText(current.fields.body);reset(n=>n+1)}
    setBase(current)
    conflict(false)
    if(patch?.is_pinned===!!current.fields.is_pinned) setPatch(undefined)
  }
  function duplicate() {
    const fields={...base.fields,...patch}
    const project_id=activeProject(fields.project_id,flow.data.projects)
    open({...blank(),fields:{body:'',is_pinned:!!fields.is_pinned,tags:fields.tags??[],project_id}})
    setText(text)
    if(fields.project_id&&!project_id) notify('副本不关联已归档或不可用的课题')
  }
  function discard() {
    open(current??neighbour())
    notify('')
  }
  return {base,text,patch,setPatch,saveNow,undo,generation,edit,choose,target,arrived,arrive,compose,composing,status,notice,notify,
    saving,failed,issue,locked,current,cleared,dirty,again,resume,erase,discard,reapply,duplicate,
    allowEmpty:()=>{setText('');reset(n=>n+1);approve(true)},pin:()=>setPatch({is_pinned:!base.fields.is_pinned})}
}
export type NoteState=ReturnType<typeof useNote>
