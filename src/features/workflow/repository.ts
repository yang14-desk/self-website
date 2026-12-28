import {template,type Command} from './repeat'
import type { SupabaseClient } from '@supabase/supabase-js'
import { type Fields, type Row, type Table, type Snapshot } from './model'

type Result = ({status:'saved'|'conflict', row:Row} | {status:'missing'|'deleted', row:null}) & {added?:Row<'tasks'>,removed?:string}
export type NotePatch=Partial<Omit<Fields['notes'],'body'>>
function matches(data:Record<string,unknown>,fields:Partial<Row['fields']>) {
  return Object.entries(fields).every(([key,value])=>Array.isArray(value)
    ?JSON.stringify(data[key])===JSON.stringify(value):data[key]===value)
}

export interface Repository {
  load(signal:AbortSignal):Promise<Snapshot>
  write(row:Row,remove:boolean,signal:AbortSignal,command?:Command,patch?:NotePatch):Promise<Result>
}

// 游标翻页，不能以短页为结束依据。数量前后不一致或页不完整时保留上轮快照。
export async function collect<T extends {id:string}>(
  fetchPage:(after?:string)=>Promise<{data:T[],count:number|null}>
) {
  const rows:T[]=[]
  let total:number|undefined
  let cursor:string|undefined
  do {
    const {data,count}=await fetchPage(cursor)
    if (count===null || (total!==undefined && rows.length+count!==total)
      || data.length>count || (!data.length && count)) throw Error('分页不完整')
    total=rows.length+count
    for (const row of data) {
      if (!row.id || (cursor && cursor>=row.id)) throw Error('分页顺序错误')
      rows.push(row)
      cursor=row.id
    }
  } while (rows.length<total)
  return rows
}

type Raw={id:string,version:number,updated_at:string,created_at:string,owner_id:string} & Record<string,unknown>
function decode<K extends Table>(table:K,raw:Raw):Row<K> {
  const {id,version,updated_at,created_at,owner_id,...fields}=raw
  if (!id || !updated_at || !Number.isSafeInteger(version) || version<1) throw Error('响应无效')
  return {table,id,version,updated_at,created_at,fields:fields as Fields[K]} as Row<K>
}

export function repository(client:SupabaseClient, invalidate:()=>void):Repository {
  const uncertain=new Set<string>()
  // 写入结果不明时留下请求快照。下次写同一条前先核对版本及实际变化。
  const pendingNotes=new Map<string,{version:number,changes:Partial<Fields['notes']>|null}>()
  function check(error:{code:string}|null) {
    if (!error) return
    if (['42501','PGRST301','PGRST303'].includes(error.code)) invalidate()
    throw Error('请求失败')
  }
  async function list<K extends Table>(table:K,signal:AbortSignal) {
    const rows=await collect<Raw>(async after=>{
      const query=client.from(table==='tasks'?'tasks_with_steps':table).select('*',{count:'exact'}).order('id').limit(250)
      if (after) query.gt('id',after)
      const {data,count,error}=await query.abortSignal(signal)
      check(error)
      return {data:data!,count}
    })
    return rows.map(raw=>decode(table,raw)).sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at))
  }
  async function insert(row:Row,signal:AbortSignal):Promise<Result> {
    if (uncertain.has(row.id)) {
      const {data,error}=await client.from(row.table).select().eq('id',row.id).abortSignal(signal).maybeSingle()
      check(error)
      if (data) {
        uncertain.delete(row.id)
        const found=decode(row.table,data)
        const same=found.version===1 && matches(data,row.fields)
        return {status:same?'saved':'conflict',row:found}
      }
    }
    uncertain.add(row.id)
    const {data,error}=await client.from(row.table).insert({id:row.id,...row.fields}).select().abortSignal(signal).single()
    check(error)
    const confirmed=decode(row.table,data)
    if (confirmed.id!==row.id) throw Error('新增未确认')
    uncertain.delete(row.id)
    return {status:'saved',row:confirmed}
  }
  return {
    async load(signal) {
      const [tasks,projects,events,notes]=await Promise.all([
        list('tasks',signal),list('projects',signal),list('events',signal),list('notes',signal),
      ])
      return {tasks,projects,events,notes}
    },
    async write(row,remove,signal,command,patch) {
      if(row.table==='tasks'&&command) {
        const {finish,...operation}=command
        const changes={...template(row.fields),repeat_rule:row.fields.repeat_rule??null,
          steps:row.fields.steps,finish,completed_at:operation.action==='plain'?row.fields.completed_at:undefined}
        const {data,error}=await client.rpc('task_action',{
          row_id:row.id,expected:row.version,changes,...operation,
        }).abortSignal(signal)
        check(error)
        if(data?.status==='missing') return {status:'missing',row:null}
        const saved=data?.row?decode('tasks',data.row):null
        if(saved&&saved.id!==row.id) throw Error('任务不匹配')
        if(data?.status==='conflict'&&saved) return {status:'conflict',row:saved}
        const extra={added:data?.added?decode('tasks',data.added):undefined,removed:data?.removed}
        if(data?.status==='deleted'&&!saved) return {status:'deleted',row:null,...extra}
        if(data?.status==='saved'&&saved) return {status:'saved',row:saved,...extra}
        throw Error('系列写入未确认')
      }
      if(row.table==='tasks') {
        const {completed_at}=row.fields
        row={...row,fields:{...template(row.fields),completed_at}}
      }
      let changes:Partial<Row['fields']>|null=remove?null:row.fields
      if(row.table==='notes') {
        // 恢复和冲突副本均复用新 ID 核实回执。普通编辑只传本次实际变更的字段。
        if(!row.version&&!remove&&row.fields.is_pinned!==undefined) return insert(row,signal)
        changes=remove?null:patch??{body:row.fields.body}
        const pending=pendingNotes.get(row.id)
        if(pending && pending.version===row.version) {
          const {data,error}=await client.from('notes').select().eq('id',row.id).abortSignal(signal).maybeSingle()
          check(error)
          if(!data && row.version) {
            pendingNotes.delete(row.id)
            return {status:remove&&!pending.changes?'deleted':'missing',row:null}
          }
          if(data && data.version!==row.version) {
            const found=decode('notes',data)
            const same=found.version===row.version+1 && pending.changes &&
              matches(data,pending.changes)
            pendingNotes.delete(row.id)
            uncertain.delete(row.id)
            return {status:same?'saved':'conflict',row:found}
          }
          uncertain.delete(row.id)
        }
        pendingNotes.set(row.id,{version:row.version,changes})
        if(!row.version&&!remove) {
          const result=await insert({...row,fields:{body:row.fields.body}},signal)
          pendingNotes.delete(row.id)
          return result
        }
      }
      if (!row.version && !remove) return insert(row,signal)
      const {data,error}=await client.rpc('write_owned',{
        target:row.table,row_id:row.id,expected:row.version,changes,
      }).abortSignal(signal)
      check(error)
      if (data?.status==='missing') {
        pendingNotes.delete(row.id)
        return {status:'missing',row:null}
      }
      const result=decode(row.table,data.row)
      if (result.id!==row.id) throw Error('写入未确认')
      pendingNotes.delete(row.id)
      if (data.status==='conflict') return {status:'conflict',row:result}
      if (remove && data.status==='deleted') return {status:'deleted',row:null}
      if (!remove && data.status==='updated' && result.version===row.version+1) return {status:'saved',row:result}
      throw Error('写入未确认')
    },
  }
}
