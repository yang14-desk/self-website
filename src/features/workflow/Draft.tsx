import {copyFields,describeRule,type Action,type Command} from './repeat'
import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react'
import { colors,priorities, type Row } from './model'
import type { Workflow } from './useWorkflow'

export const DirtyContext=createContext<(key:symbol,dirty:boolean)=>void>(()=>{})

export function useDraft<T extends Row>(flow:Workflow,initial:()=>T,onSaved?:(row:T|null)=>void,onDiscard?:()=>void) {
  const [draft,setDraft]=useState(initial)
  const [phase,setPhase]=useState<'clean'|'dirty'|'saving'|'failed'|'synced'|'conflict'>('clean')
  const latest=useRef(draft)
  const pending=useRef<Command|undefined>(undefined)
  const deleting=useRef(false)
  const busy=useRef(false)
  const mark=useContext(DirtyContext)
  const dirty=phase!=='clean' && phase!=='synced'
  useLayoutEffect(()=>{
    if (!dirty) return
    const key=Symbol()
    mark(key,true)
    return ()=>mark(key,false)
  },[dirty,mark])
  const current=flow.data[draft.table].find(r=>r.id===draft.id) as T|undefined
  // 若提交已到达服务端但确认丢失，允许带原操作标识重放，即使轮询已看见新版本。
  const replay=phase==='failed'&&!!pending.current
  const issue=phase==='conflict' || (!replay && phase!=='saving' && draft.version>0 && current?.version!==draft.version)
  function replace(row:T,changed=false) {
    latest.current=row
    setDraft(row)
    pending.current=undefined
    deleting.current=false
    setPhase(changed?'dirty':'clean')
  }
  function edit(patch:Partial<T['fields']>) {
    latest.current={...latest.current,fields:{...latest.current.fields,...patch}}
    setDraft(latest.current)
    pending.current=undefined
    deleting.current=false
    if (!busy.current && phase!=='conflict' && (phase!=='failed'||draft.table==='tasks'&&(draft.fields.series_id||!draft.version))) setPhase('dirty')
  }
  async function save(remove=false,override?:T,action?:Action,finish=false) {
    if (busy.current || issue) return
    const sent=override??latest.current
    if (override) { latest.current=sent; setDraft(sent) }
    if(remove&&sent.table==='tasks'&&!sent.fields.series_id&&!action) pending.current=undefined
    if(sent.table==='tasks'&&(action||sent.fields.repeat_rule||sent.fields.series_id||(!remove&&sent.fields.steps))) {
      const op=action??pending.current?.action??(remove?'delete':sent.fields.repeat_rule?'save':sent.fields.series_id?'stop':'plain')
      if(pending.current?.action!==op) pending.current={action:op,token:crypto.randomUUID(),finish}
    }
    busy.current=true
    deleting.current=remove
    setPhase('saving')
    try {
      const result=await flow.save(sent,remove,pending.current)
      if (result.status==='missing' || result.status==='conflict') {
        // 新增 ID 已存在且内容不同，也作为版本冲突交由站主选择。
        setPhase('conflict')
        return
      }
      const row=result.row as T|null
      if (latest.current!==sent) {
        replace({...(row??initial()),fields:latest.current.fields},true)
      } else {
        replace(row??initial())
        setPhase('synced')
        onSaved?.(row)
      }
    } catch {
      setPhase('failed')
    } finally { busy.current=false }
  }
  const message=issue?'':phase==='saving'?'保存中…':phase==='synced'?'已同步':
    phase==='failed'?'保存失败，本页输入已保留。':phase==='dirty'?'未同步':''
  const feedback=<div className="sync" aria-live="polite">
    {issue ? <div className="conflict" role="alert">
      {current ? <>远端有新版本，本页输入已保留。<pre>{describe(current,flow)}</pre>
        <button onClick={()=>replace(current)}>加载新版</button>
        {!(draft.table==='tasks'&&(current.table==='tasks'&&current.fields.series_id&&
          (current.fields.completed_at||draft.fields.completed_at!==current.fields.completed_at))) &&
          <button onClick={()=>replace({...current,fields:draft.fields},true)}>重新应用本页修改</button>}
      </> : <>远端已删除，本页输入已保留。<button onClick={()=>onDiscard?onDiscard():replace(initial())}>放弃本页输入</button></>}
      <button onClick={()=>replace({...draft,id:crypto.randomUUID(),version:0,updated_at:'',fields:draft.table==='tasks'?copyFields(draft.fields):draft.fields} as T,true)}>保留为新副本</button>
    </div> : <>{message}{phase==='failed' && <button onClick={()=>void save(deleting.current)}>重试</button>}</>}
  </div>
  return {draft,edit,replace,save,feedback,phase,dirty,issue,saving:phase==='saving'}
}

function describe(row:Row,flow:Workflow) {
  switch(row.table) {
    case 'notes':return row.fields.body
    case 'projects':return [row.fields.name,row.fields.description,colors[row.fields.color??'blue'],row.fields.archived_at?'已归档':''].filter(Boolean).join(' · ')
    case 'events':return [row.fields.title,row.fields.due_on,row.fields.resolved_at?'已处理':'待处理'].join(' · ')
    case 'tasks':return [row.fields.title,flow.data.projects.find(p=>p.id===row.fields.project_id)?.fields.name??'无课题',
      priorities[row.fields.priority]+'优先级',row.fields.planned_on?'计划 '+row.fields.planned_on:'无计划日',
      row.fields.due_on?'截止 '+row.fields.due_on:'无截止日',row.fields.completed_at?'已完成':'待办',
      row.fields.repeat_rule?describeRule(row.fields.repeat_rule)+' · '+(row.fields.repeat_rule.end??'长期')+
        (row.fields.repeat_rule.copy?' · 沿用备注':' · 不沿用备注'):'不重复',row.fields.note||'无备注',...(row.fields.steps??[]).map(s=>(s.completed_at?'✓ ':'○ ')+s.title)].join(' · ')
  }
}
