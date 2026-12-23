import type { SupabaseClient } from '@supabase/supabase-js'
import { parseCatalog, type Catalog } from '../../../shared/bookmarks'
import type { Base } from './draft'

function checkVersion(value:Base) {
  if (![value.blobSha,value.commitSha].every(s=>/^[a-f0-9]{40}$/.test(s))) throw Error()
  return {blobSha:value.blobSha,commitSha:value.commitSha}
}
const base=(value:Base)=>({...checkVersion(value),catalog:parseCatalog(value.catalog)})

export function publishing(client:SupabaseClient,signal:AbortSignal,invalidate:()=>void) {
  async function invoke(name:string,body?:{baseBlobSha:string,catalog:Catalog}) {
    const {data,error}=await client.functions.invoke('bookmarks-'+name,{
      method:body?'POST':'GET',body,signal:AbortSignal.any([signal,AbortSignal.timeout(20000)]),
    })
    signal.throwIfAborted()
    if (error) {
      if ([401,403].includes(error.context?.status)) invalidate()
      throw error
    }
    return data
  }
  return {
    async read() {
      const data=await invoke('base')
      return {...base(data),publishEnabled:data.publishEnabled===true,online:data.online?base(data.online):null}
    },
    async submit(baseBlobSha:string,catalog:Catalog) {
      return {...checkVersion(await invoke('publish',{baseBlobSha,catalog})),catalog}
    },
    async status(commitSha:string) {
      const data=await invoke('status?commitSha='+commitSha)
      return {success:data.state==='success',online:data.online?base(data.online):null,current:data.current===true,
        failed:data.state==='failed',runId:Number.isSafeInteger(data.runId) && data.runId>0?Number(data.runId):null}
    },
  }
}
export type Publisher=ReturnType<typeof publishing>
