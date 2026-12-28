import {useContext,useEffect,useEffectEvent,useLayoutEffect,useRef,useState} from 'react'
import {useNoteUndo} from './useNoteUndo'
import {DirtyContext} from './Draft'
import type {Workflow} from './useWorkflow'
import {blank,splitNote,type Note} from './noteModel'

type Destination={kind:'select',id:string}|{kind:'all',id?:string}|{kind:'new'|'back'|'delete'}
type Operation='body'|'pin'|'delete'

export function useNote(flow:Workflow,rows:Note[],home:boolean,entry?:string) {
  const [base,setBase]=useState<Note>(()=>entry?rows.find(r=>r.id===entry)??blank():!home&&rows[0]||blank())
  const undo=useNoteUndo(flow)
  const removedHere=useRef(false)
  const [immediate,flush]=useState(false)
  const [text,setText]=useState(base.fields.body)
  const [generation,reset]=useState(0)
  const [target,request]=useState<Destination>()
  const [arrived,arrive]=useState<Destination>()
  const [pin,setPin]=useState<boolean>()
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
  const changed=base.version?text!==base.fields.body:!!text.trim()
  const dirty=!!(changed||saving||failed||conflicted||pin!==undefined||deleting||composing)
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
    setPin(undefined)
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
    const row={...base,fields:{...base.fields,body:text,...(op==='pin'?{is_pinned:pin}:{})}}
    busy.current=true
    setSaving(op)
    try {
      const result=await flow.save(row,op==='delete',undefined,op==='pin')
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
        if(op==='pin') setPin(undefined)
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
    if(retry==='body'&&!base.version&&!text.trim()) {retryWith(undefined);return}
    if(retry) {
      retryWith(undefined)
      void submit(retry)
      return
    }
    if(changed) {
      if(immediate||target||pin!==undefined||allowEmpty) void submit('body')
      else {
        const timer=setTimeout(()=>void submit('body'),1000)
        return ()=>clearTimeout(timer)
      }
    } else if(immediate) flush(false)
    else if(pin!==undefined) void submit('pin')
    else if(target) {
      // 目标按 ID 查当前快照，排序变化不影响选择。
      request(undefined)
      if(target.kind==='delete') {erase();return}
      if(target.kind==='select') {
        const next=rows.find(n=>n.id===target.id)
        if(!next) {notify('目标便签已删除，仍停留在当前便签');return}
        if(next.id!==base.id) open(next)
      }
      if(target.kind==='new') open(base.version?blank():base)
      arrive(target)
    }
  },[rows,base,text,target,pin,saving,failed,issue,conflicted,remote,composing,deleting,retry,allowEmpty,immediate])

  function choose(to?:Destination) {
    if(composing||locked||failed||issue) return
    notify('')
    request(to)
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
    if(saving||changed&&!cleared) {choose({kind:'delete'});return}
    const title=splitNote(text).title.trim()||splitNote(base.fields.body).title.trim()||'未命名便签'
    if(confirm('确认删除「'+title.slice(0,60)+'」'+(changed?'及当前修改':'')+'？')) {
      request(undefined)
      setPin(undefined)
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
    setPin(undefined)
    request(undefined)
  }
  function reapply() {
    if(!current) return
    if(text===base.fields.body) {setText(current.fields.body);reset(n=>n+1)}
    setBase(current)
    conflict(false)
    if(pin===!!current.fields.is_pinned) setPin(undefined)
  }
  function duplicate() {
    const copy=blank()
    open(copy)
    setText(text)
  }
  function discard() {
    open(current??neighbour())
    notify('')
  }
  return {base,text,saveNow,undo,generation,edit,choose,target,arrived,arrive,compose,composing,status,notice,notify,
    saving,failed,issue,locked,current,cleared,dirty,again,resume,erase,discard,reapply,duplicate,
    allowEmpty:()=>{setText('');reset(n=>n+1);approve(true)},pin:()=>setPin(!base.fields.is_pinned),pinPending:pin!==undefined}
}
export type NoteState=ReturnType<typeof useNote>
