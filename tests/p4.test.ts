import { readonlyFunction,publishingFunction } from '../scripts/readonly-functions'
import { describe,expect,it } from 'vitest'
import { advance, remaining, initial, displayTime } from '../src/features/focus/clock'
import { changes,compare,merge,insert,removeEntry,saveEntry } from '../src/features/bookmarks/draft'
import { handler } from '../supabase/functions/_shared/handler'
import { mockGitHub } from './mockGitHub'

it('毫秒余量不随暂停时间减少，偏好改变不影响本轮，过期一次切换',()=>{
  const minutes={focus:25,rest:5}
  const start=advance(initial,minutes,'start',0)
  const pause=advance(start,minutes,'pause',12634)
  const other={focus:1,rest:2}
  expect(remaining(pause,other,10000000)).toBe(1487366)
  const resume=advance(pause,other,'resume',10000000)
  expect(displayTime(remaining(resume,other,11487365))).toBe('00:01')
  const done=advance(resume,other,'check',11487366)
  expect(done).toEqual({state:'ready',phase:'rest'})
  expect(advance(done,other,'check',15000000)).toBe(done)
  expect(advance(done,other,'reset',15000000)).toBe(initial)
  expect(advance(advance(done,other,'start',0),other,'check',120000)).toEqual(initial)
})

it('按 ID 识别排序、删除、同时修改，冲突须逐项决定',()=>{
  const base=mockGitHub().state.repo.catalog
  const local=insert(base,'bookmarks',base.bookmarks[0].id,base.bookmarks[2].id)!.work
  const remote=removeEntry(base,base.bookmarks[0])
  const rows=compare(base,local,remote)
  expect(changes(base,local,'bookmarks').changed).toHaveLength(2)
  expect(()=>merge(rows,new Map())).toThrow('逐项')
  const result=merge(rows,new Map([[base.bookmarks[0].id,'remote']]))
  expect(result.bookmarks).toHaveLength(21)
  expect(result.bookmarks[0].order).toBe(1)
  expect(()=>removeEntry(base,base.categories[0])).toThrow('迁入')
  expect(()=>saveEntry(base,{...base.bookmarks[0],url:base.bookmarks[1].url})).toThrow('已有条目')
})
it('多条冲突分别选择，保留双方未冲突的改名和分类变动',()=>{
  const base=mockGitHub().state.repo.catalog
  const local=structuredClone(base)
  const remote=structuredClone(base)
  const [first,second]=base.bookmarks
  local.bookmarks[0].title='本机标题'
  remote.bookmarks[0].title='新版标题'
  local.bookmarks[1].favorite=!second.favorite
  remote.bookmarks.splice(1,1)
  local.categories[0].name='本机分类'
  remote.bookmarks[1].title='另一端改名'
  const rows=compare(base,local,remote)
  expect(rows.filter(row=>!row.choice).map(row=>row.id)).toEqual([first.id,second.id])
  expect(()=>merge(rows,new Map([[first.id,'local']]))).toThrow('逐项')
  const result=merge(rows,new Map([[first.id,'local'],[second.id,'remote']]))
  expect(result.bookmarks[0]).toEqual(local.bookmarks[0])
  expect(result.bookmarks.slice(1)).toEqual(remote.bookmarks.slice(1))
  expect(result.categories).toEqual(local.categories)
})

const config={url:'https://isolated-example.supabase.co',key:'public',token:'fixture',publishEnabled:true,origin:'https://example.org'}
const sha='a'.repeat(40)
function fixture() {
  const {state,fetch}=mockGitHub()
  function invoke(endpoint:'base'|'status'|'publish',body?:unknown,search='',authorization='Bearer demo') {
    return handler(endpoint,config,fetch)(new Request('https://example.org/'+endpoint+search,
      {method:body?'POST':'GET',headers:{authorization},body:JSON.stringify(body)}))
  }
  return {invoke,state}
}
describe('隔离发布函数',()=>{
  for (const endpoint of ['base','publish','status'] as const) {
    it(endpoint+' 独立拒绝匿名、无效令牌和非站主，不接触仓库',async()=>{
      const {invoke,state}=fixture()
      const body=endpoint==='publish'?{}:undefined
      expect((await invoke(endpoint,body,'','')).status).toBe(401)
      state.valid=false
      expect((await invoke(endpoint,body)).status).toBe(401)
      state.valid=true
      state.owner=false
      expect((await invoke(endpoint,body)).status).toBe(403)
      expect(state.paths.every(p=>p==='/auth/v1/user'||p==='/rest/v1/rpc/is_site_owner')).toBe(true)
      expect(state.puts).toBe(0)
    })
  }
  it('只读模式不转发授权头，禁止提交和指定其他来源',async()=>{
    const {state,fetch:mock}=mockGitHub()
    const fetch:typeof mock=async(url,init)=>{
      if (!String(url).startsWith(config.url)) expect(new Headers(init?.headers).has('authorization')).toBe(false)
      return mock(url,init)
    }
    const readonly={...config,token:'',publishEnabled:false}
    const request=(method:string,origin=config.origin)=>new Request('https://example.org/',{method,headers:{origin,authorization:'Bearer demo'}})
    const read=handler('base',readonly,fetch)
    expect((await read(request('POST'))).status).toBe(405)
    expect((await read(request('GET','https://other.example.org'))).status).toBe(403)
    expect((await (await read(request('GET'))).json()).publishEnabled).toBe(false)
    expect((await handler('publish',readonly,fetch)(request('POST'))).status).toBe(503)
    expect(state.puts).toBe(0)
  })
  it('拒绝额外路径、字段、错误引用、重复 ID、非法协议及过期基线',async()=>{
    const {state,invoke}=fixture()
    const catalog=state.repo.catalog
    const valid={baseBlobSha:sha,catalog}
    for (const body of [{...valid,path:'private'},{...valid,branch:'other'},{...valid,catalog:{...catalog,notes:[]}},
      ...[{url:'file:///example'},{categoryId:'other'},{id:'demo-2'},{secret:'x'}].map(patch=>({...valid,
        catalog:{...catalog,bookmarks:[{...catalog.bookmarks[0],...patch},...catalog.bookmarks.slice(1)]}}))]) {
      expect((await invoke('publish',body)).status).toBe(400)
    }
    expect((await invoke('base',undefined,'?repo=other')).status).toBe(400)
    expect((await invoke('status',undefined,'?commitSha='+sha+'&path=other')).status).toBe(400)
    expect((await invoke('publish',{...valid,baseBlobSha:'9'.repeat(40)})).status).toBe(409)
    expect((await invoke('publish',valid)).status).toBe(422)
    expect(state.puts).toBe(0)
  })
  it('仅从文件提交读取基线，中文快照往返后可按线上内容核实',async()=>{
    const {invoke,state}=fixture()
    const base=await (await invoke('base')).json()
    expect(base).toEqual({...state.repo,online:state.online,publishEnabled:true})
    base.catalog.bookmarks[0].title='示例 🧭'
    const result=await (await invoke('publish',{baseBlobSha:base.blobSha,catalog:base.catalog})).json()
    expect(result.blobSha).not.toBe(sha)
    expect(state.puts).toBe(1)
    const status=async()=> (await invoke('status',undefined,'?commitSha='+result.commitSha)).json()
    expect((await status()).online.blobSha).toBe(sha)
    state.online={...state.repo}
    expect((await status()).online.catalog).toEqual(base.catalog)
  })
})

it('两个只读函数使用固定入口及 JWT 校验，部署文件不读取写入配置',()=>{
  for(const kind of ['base','status'] as const) {
    const payload=readonlyFunction(kind)
    expect(payload.verify_jwt).toBe(true)
    expect(payload.files.map(f=>f.name)).toEqual(['index.ts','deno.json','_shared/serve.ts','_shared/handler.ts','shared/bookmarks.ts','shared/target.ts'])
    const entry=payload.files.find(f=>f.name===payload.entrypoint_path)!
    expect(entry.content).toContain("serve('"+kind+"')")
    const serve=payload.files.find(f=>f.name==='_shared/serve.ts')!
    expect(serve.content).toContain("token:''")
    expect(serve.content).toContain('publishEnabled:false')
    expect(serve.content).not.toContain('GITHUB_TOKEN')
  }
})

it('发布联调包保持 JWT 校验，只有发布入口可读取写入凭证',()=>{
  for (const kind of ['base','publish'] as const) {
    const pkg=publishingFunction(kind)
    expect(pkg.name).toBe('bookmarks-'+kind)
    expect(pkg.verify_jwt).toBe(true)
    const serve=pkg.files.find(file=>file.name==='_shared/serve.ts')!.content
    expect(serve.includes('BOOKMARKS_GITHUB_TOKEN')).toBe(kind==='publish')
    expect(serve).toContain("env('BOOKMARKS_PUBLISH_ENABLED')==='true'")
    expect(serve).toContain("env('BOOKMARKS_ORIGIN')")
  }
})
