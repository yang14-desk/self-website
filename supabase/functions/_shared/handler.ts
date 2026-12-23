import { repo, origin, base as siteBase } from '../../../shared/target.ts'
import { z } from 'zod'
import { parseCatalog, catalogSchema } from '../../../shared/bookmarks.ts'

type Endpoint='base'|'publish'|'status'
type Config={url:string,key:string,token:string,origin:string,publishEnabled?:boolean}
const sha=z.string().regex(/^[0-9a-f]{40}$/)
const payload=z.strictObject({baseBlobSha:sha,catalog:catalogSchema})
const api='https://api.github.com/repos/'+repo
const pages=origin+siteBase
const file='data/bookmarks.json'
const branch='main'

function encode(text:string) {
  const bytes=new TextEncoder().encode(text)
  let binary=''
  for (let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(binary)
}
function decode(content:string) {
  return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(content),c=>c.charCodeAt(0)))
}

export function handler(endpoint:Endpoint,config:Config,request:typeof fetch=fetch) {
  return async (req:Request)=>{
    const headers={
      'Access-Control-Allow-Origin':config.origin,'Access-Control-Allow-Methods':endpoint==='publish'?'POST, OPTIONS':'GET, OPTIONS',
      'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info',
      'Cache-Control':'no-store','Vary':'Origin',
    }
    const reply=(body:unknown,status=200)=>Response.json(body,{status,headers})
    if (!config.origin || (req.headers.has('origin') && req.headers.get('origin')!==config.origin)) return reply({},403)
    if (req.method==='OPTIONS') return new Response(null,{status:204,headers})
    if (req.method!==(endpoint==='publish'?'POST':'GET')) return reply({},405)
    const authorization=req.headers.get('authorization')??''
    if (!/^Bearer [^\s]+$/i.test(authorization)) return reply({},401)
    const signal=AbortSignal.timeout(15000)
    const call=(url:string,init?:RequestInit)=>request(url,{...init,cache:'no-store',redirect:'error',signal})
    try {
      const auth={authorization,apikey:config.key}
      const user=await call(config.url+'/auth/v1/user',{headers:auth})
      if (!user.ok || !(await user.json()).id) return reply({},401)
      const owner=await call(config.url+'/rest/v1/rpc/is_site_owner',{method:'POST',headers:{...auth,'Content-Type':'application/json'},body:'{}'})
      if (!owner.ok || await owner.json()!==true) return reply({},403)
      if (endpoint==='publish' && (!config.token || !config.publishEnabled)) return reply({},503)
      const params=new URL(req.url).searchParams
      if (endpoint!=='status' && params.size) return reply({},400)
      const github=(path:string,body?:unknown)=>call(api+path,{
        method:body?'PUT':'GET',body:body?JSON.stringify(body):undefined,
        headers:{...(config.token?{Authorization:'Bearer '+config.token}:{}),Accept:'application/vnd.github+json',
          'Content-Type':'application/json','User-Agent':'self-website'},
      })
      async function get(path:string) {
        const response=await github(path)
        if (!response.ok) throw Error()
        return response.json()
      }
      async function base() {
        // 先定位文件提交，再按不可变提交读取，避免下一次 main 推送混入本次响应。
        const log=await get('/commits?sha='+branch+'&path='+file+'&per_page=1')
        const commitSha=sha.parse(log[0].sha)
        const data=await get('/contents/'+file+'?ref='+commitSha)
        if (data.type!=='file' || data.encoding!=='base64' || data.path!==file) throw Error()
        return {commitSha,blobSha:sha.parse(data.sha),catalog:parseCatalog(JSON.parse(decode(data.content)))}
      }
      // 只向固定 Pages 站点发送无凭据的请求。版本或内容无法核对时保持待确认。
      async function onlineVersion() {
        try {
          const suffix='?check='+crypto.randomUUID()
          const [version,content]=await Promise.all([call(pages+'version.json'+suffix),call(pages+file+suffix)])
          if (version.ok && content.ok) {
            const info=await version.json()
            return {commitSha:sha.parse(info.commitSha),blobSha:sha.parse(info.blobSha),catalog:parseCatalog(await content.json())}
          }
        } catch { /* 下次再核对 */ }
        return null
      }
      if (endpoint==='base') {
        const [current,online]=await Promise.all([base(),onlineVersion()])
        return reply({...current,online,publishEnabled:config.publishEnabled===true})
      }
      if (endpoint==='publish') {
        const input=payload.safeParse(await req.json().catch(()=>null))
        if (!input.success) return reply({error:'invalid'},400)
        const {catalog,baseBlobSha}=input.data
        const old=await base()
        if (old.blobSha!==baseBlobSha) return reply({error:'conflict'},409)
        const snapshot=parseCatalog(catalog)
        if (JSON.stringify(old.catalog)===JSON.stringify(snapshot)) return reply({error:'unchanged'},422)
        const content=encode(JSON.stringify(snapshot,null,2)+'\n')
        if (content.length>1300000) return reply({error:'too-large'},413)
        const result=await github('/contents/'+file,{message:'更新公开收藏',branch,sha:baseBlobSha,content})
        if (result.status===409) return reply({error:'conflict'},409)
        if (!result.ok) return reply({},502)
        const data=await result.json()
        return reply({blobSha:sha.parse(data.content.sha),commitSha:sha.parse(data.commit.sha)})
      }
      const commit=params.get('commitSha')
      if (params.size!==1 || !sha.safeParse(commit).success) return reply({},400)
      const [head,runs]=await Promise.all([get('/commits/'+branch),
        get('/actions/workflows/pages.yml/runs?branch='+branch+'&head_sha='+commit)])
      const run=runs.workflow_runs.find((item:{head_sha:string,head_branch:string})=>
        item.head_sha===commit && item.head_branch===branch)
      const runId=Number.isSafeInteger(run?.id)?run.id:null
      const current=sha.parse(head.sha)===commit
      const state=run?.status!=='completed'?'pending':run.conclusion==='success'?'success':'failed'
      return reply({state,runId,current,online:await onlineVersion()})
    } catch { return reply({},502) }
  }
}
