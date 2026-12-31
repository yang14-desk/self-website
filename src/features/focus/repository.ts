import type {SupabaseClient} from '@supabase/supabase-js'
import type {Entry,History} from './history'

export interface FocusRepo {
  demo?:boolean
  load(signal:AbortSignal,range?:{fromMs:number,untilMs:number}):Promise<History>
  save(row:Entry,signal:AbortSignal):Promise<void>
  remove(id:string,signal:AbortSignal):Promise<void>
}
export function focusRepo(client:SupabaseClient,invalidate:()=>void):FocusRepo {
  let cache:{key:string,revision:number,book:History}|undefined
  async function call(operation:string,payload:object,signal:AbortSignal){
    const {error,data}=await client.rpc('focus_history',{operation,payload})
      .abortSignal(AbortSignal.any([signal,AbortSignal.timeout(12000)]))
    if(error){
      if(['42501','PGRST301','PGRST303'].includes(error.code)&&!signal.aborted)invalidate()
      throw error
    }
    signal.throwIfAborted()
    return data
  }
  return {
    async load(signal,range){
      const key=range?range.fromMs+'-'+range.untilMs:'all'
      const previous=cache?.key===key?cache:undefined
      const rows:Entry[]=[]
      let revision:number|undefined,after:string|undefined
      for(;;){
        const page=await call('list',{...range,...(after?{after}:{known:previous?.revision})},signal)
        if(!after&&page?.unchanged&&previous)return previous.book
        if(!Array.isArray(page?.rows)||!Number.isSafeInteger(page.since)||!Number.isSafeInteger(page.revision)
          ||(revision!==undefined&&revision!==page.revision))throw Error('历史已变化')
        revision=page.revision
        for(const entry of page.rows){
          if(!entry.id||(after&&entry.id<=after)||!entry.spans?.length)throw Error('记录无效')
          after=entry.id
          rows.push(entry)
        }
        if(page.rows.length<500){
          const book={since:page.since,rows}
          cache={key,revision:page.revision,book}
          return book
        }
      }
    },
    async save(row,signal){
      const result=await call('save',row,signal)
      if(result!=='saved'&&result!=='deleted')throw Error('记录冲突')
    },
    async remove(id,signal){
      if(await call('delete',{id,version:1},signal)!=='deleted')throw Error('删除未确认')
    }
  }
}
