import { readFileSync } from 'node:fs'
import type { Catalog } from '../shared/bookmarks'

export function mockGitHub() {
  const catalog:Catalog=JSON.parse(readFileSync('tests/fixture-catalog.json','utf8'))
  const repo={commitSha:'1'.repeat(40),blobSha:'a'.repeat(40),catalog}
  const state={repo,online:{...repo},owner:true,valid:true,fail:false,lose:false,
    result:'pending',puts:0,reads:0,head:'',paths:[] as string[]}
  const fetch:typeof globalThis.fetch=async (input,init)=>{
    const url=new URL(String(input)),path=url.pathname
    const json=Response.json
    state.paths.push(path)
    if (path==='/auth/v1/user') return state.valid?json({id:'demo'}):json({}, {status:401})
    if (path==='/rest/v1/rpc/is_site_owner') return json(state.owner)
    if (url.href.startsWith('https://yang14-desk.github.io/self-website/')) {
      if (new Headers(init?.headers).has('authorization')) throw Error()
      return json(path.endsWith('version.json')?state.online:state.online.catalog)
    }
    if (!url.href.startsWith('https://api.github.com/repos/yang14-desk/self-website/')) throw Error()
    if (path.endsWith('/commits/main')) return json({sha:state.head||repo.commitSha})
    if (path.endsWith('/commits')) return json([{sha:repo.commitSha}])
    if (path.endsWith('/actions/workflows/pages.yml/runs')) return json({workflow_runs:[
      {head_sha:repo.commitSha,head_branch:'main',status:state.result==='pending'?'in_progress':'completed',conclusion:state.result,id:25},
    ]})
    if (!path.endsWith('/contents/data/bookmarks.json')) throw Error()
    if (init?.method==='PUT') {
      const body=JSON.parse(String(init.body))
      if (body.branch!=='main' || body.sha!==repo.blobSha) return json({}, {status:409})
      if (state.fail) return json({}, {status:503})
      repo.catalog=JSON.parse(Buffer.from(body.content,'base64').toString('utf8'))
      state.puts++
      repo.commitSha=String(state.puts+1).repeat(40)
      repo.blobSha=String.fromCharCode(97+state.puts).repeat(40)
      return json({content:{sha:repo.blobSha},commit:{sha:repo.commitSha}})
    }
    if (url.searchParams.get('ref')!==repo.commitSha) throw Error()
    state.reads++
    return json({type:'file',path:'data/bookmarks.json',sha:repo.blobSha,encoding:'base64',
      content:Buffer.from(JSON.stringify(repo.catalog)).toString('base64')})
  }
  return {state,fetch}
}
