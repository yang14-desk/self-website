import { expect, it, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { allowRelease, productionConfig } from '../scripts/production.ts'
import { repo, base, project, origin } from '../shared/target.ts'
import { serve } from '../supabase/functions/_shared/serve.ts'

const sha='a'.repeat(40)
const push={created:false,deleted:false,before:'b'.repeat(40),after:sha}
const env={GITHUB_REPOSITORY:repo,GITHUB_REF:'refs/heads/main',GITHUB_SHA:sha,GITHUB_EVENT_NAME:'push'}
it('推送须明确启用，首次推送和不完整事件始终拒绝',()=>{
  const on={...env,PAGES_AUTO_DEPLOY:'true'}
  expect(allowRelease(env,push)).toBe(false)
  expect(allowRelease(on,push)).toBe(true)
  for(const change of [{created:true},{created:undefined},{deleted:true},{before:undefined},
    {before:'0'.repeat(40)},{after:undefined},{after:push.before}]) {
    expect(allowRelease(on,{...push,...change})).toBe(false)
  }
  for(const change of [{GITHUB_EVENT_NAME:'pull_request'},{GITHUB_REF:'refs/heads/topic'},
    {GITHUB_REPOSITORY:'other/self-website'},{PAGES_AUTO_DEPLOY:'false'}]){
    expect(allowRelease({...on,...change},push)).toBe(false)
  }
})
it('手动部署只允许当前正式库 main 对应的完整提交',()=>{
  const manual={...env,GITHUB_EVENT_NAME:'workflow_dispatch'}
  for(const commit of ['',sha.slice(0,8),push.before,sha]){
    expect(allowRelease(manual,{inputs:{commit}})).toBe(commit===sha)
  }
  expect(allowRelease({...manual,GITHUB_REF:'refs/tags/main'},{inputs:{commit:sha}})).toBe(false)
})
it('工作流构建与部署依赖放行结果，权限仅在部署时提高',()=>{
  const yml=readFileSync('.github/workflows/pages.yml','utf8')
  expect(yml).toContain("github.repository == '"+repo+"'")
  expect(yml).toContain('github.event.created == false')
  expect(yml).toContain("vars.PAGES_AUTO_DEPLOY == 'true'")
  expect(yml).toContain('node scripts/release-gate.ts')
  expect(yml.match(/needs\.check\.outputs\.allowed == 'true'/g)).toHaveLength(2)
  expect(yml.split('\n  deploy:')[0]).not.toMatch(/: write/)
  expect(yml).not.toMatch(/contents: write|pull_request|secrets\.|BOOKMARKS_GITHUB_TOKEN/)
  expect(yml).toContain('SITE_BASE: '+base)
  expect(yml).toContain(origin+base)
})
it('构建拒绝无认证或其他项目的参数',()=>{
  for(const config of [{},{SITE_BASE:base,SUPABASE_URL:project},
    {SITE_BASE:base,SUPABASE_URL:project,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fake'}]){
    expect(()=>productionConfig(config)).toThrow()
  }
})
afterEach(()=>vi.unstubAllGlobals())
it('三个函数拒绝缺参、错库和错误来源，服务端开关默认关', async()=>{
  const values:Record<string,string>={SUPABASE_URL:project,SUPABASE_ANON_KEY:'test',BOOKMARKS_ORIGIN:origin}
  const start=vi.fn()
  const get=vi.fn((name:string)=>values[name])
  vi.stubGlobal('Deno',{env:{get},serve:start})
  for(const endpoint of ['base','status','publish'] as const){
    for(const [name,bad] of [['SUPABASE_URL','https://invalid.example'],['SUPABASE_ANON_KEY',''],
      ['BOOKMARKS_ORIGIN',''],['BOOKMARKS_ORIGIN',origin+base],['BOOKMARKS_ORIGIN','http://127.0.0.1']]){
      const old=values[name]
      values[name]=bad
      expect(()=>serve(endpoint)).toThrow()
      values[name]=old
    }
    get.mockClear()
    serve(endpoint)
    expect(get.mock.calls.flat().includes('BOOKMARKS_GITHUB_TOKEN')).toBe(endpoint==='publish')
  }
  expect(start).toHaveBeenCalledTimes(3)
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(Response.json({id:'demo'})).mockResolvedValueOnce(Response.json(true)))
  values.BOOKMARKS_GITHUB_TOKEN='fixture'
  serve('publish')
  const response=await start.mock.lastCall![0](new Request(project,{method:'POST',headers:{authorization:'Bearer sample',origin}}))
  expect(response.status).toBe(503)
  expect(fetch).toHaveBeenCalledTimes(2)
})
