import {test,expect,type BrowserContext} from '@playwright/test'

import { handler } from '../supabase/functions/_shared/handler'
import { mockGitHub } from './mockGitHub'

type Pref={id:string,version:number,focus_minutes:number,break_minutes:number,time_zone:string,search_provider:string}
function fixture() {
  let row:Pref|undefined
  const git=mockGitHub()
  const state={publishEnabled:true,user:'demo-user',enabled:true, allowed:true, expired:false, logouts:0,reads:0,verified:false,challenge:false,redirect:'',hold:Promise.resolve(),preferences:Promise.resolve()}
  async function mock(context:BrowserContext,root:string) {
    await context.route('**/*',async route=>{
      const req=route.request()
      const url=new URL(req.url())
      if (url.href.startsWith(root)) return route.continue()
      if (url.origin!=='https://isolated-example.supabase.co') return route.abort()
      if (req.method()==='OPTIONS') return route.fulfill({status:204})
      const send=(json:unknown)=>route.fulfill({json})
      if (url.pathname.includes('/functions/v1/bookmarks-')) {
        const endpoint=url.pathname.split('-').at(-1) as 'base'|'publish'|'status'
        const response=await handler(endpoint,{url:url.origin,key:'sample',origin:new URL(root).origin,token:state.publishEnabled?'fixture':'',publishEnabled:state.publishEnabled},git.fetch)(
          new Request(req.url(),{method:req.method(),headers:req.headers(),body:req.postData()}))
        if (endpoint==='publish' && git.state.lose) return route.abort()
        return route.fulfill({status:response.status,json:await response.json()})
      }
      if (url.pathname.endsWith('/is_site_owner') && state.expired) return send(false)
      switch(url.pathname) {
        case '/auth/v1/settings': return send({external:{github:state.enabled}})
        case '/auth/v1/authorize':
          state.challenge=url.searchParams.get('code_challenge_method')?.toLowerCase()==='s256'
            && !!url.searchParams.get('code_challenge') && url.searchParams.get('provider')==='github'
          state.redirect=url.searchParams.get('redirect_to')??''
          return route.fulfill({status:302,headers:{location:root+'?code=demo'}})
        case '/auth/v1/token':
          state.verified=!!req.postDataJSON().code_verifier && req.postDataJSON().auth_code==='demo'
          return send({access_token:'demo-access',refresh_token:'demo-refresh',token_type:'bearer',
            expires_in:3600,user:{id:state.user,app_metadata:{provider:'github'}}})
        case '/auth/v1/logout':
          state.logouts++
          return route.fulfill({status:204})
        case '/rest/v1/rpc/is_site_owner':
          await state.hold
          return send(state.allowed)
        case '/rest/v1/tasks_with_steps':
        case '/rest/v1/tasks':
        case '/rest/v1/events':
        case '/rest/v1/projects':
        case '/rest/v1/notes':
          return route.fulfill({json:[],headers:{'content-range':'*/0','access-control-expose-headers':'content-range'}})
        case '/rest/v1/preferences':
          await state.preferences
          state.reads++
          if (req.method()==='POST') {
            row={...req.postDataJSON(),version:1,focus_minutes:25,break_minutes:5,search_provider:'Google Scholar'}
            return send(row)
          }
          return send(row?[row]:[])
        case '/rest/v1/rpc/write_owned': {
          if (state.expired) return route.fulfill({status:401,json:{code:'PGRST303',message:'JWT expired'}})
          const body=req.postDataJSON()
          if (!row || body.expected!==row.version) return send({status:'conflict',row})
          row={...row,...body.changes,version:row.version+1}
          return send({status:'updated',row})
        }
        default: return route.abort()
      }
    })
  }
  return {mock,state,git}
}
test('P9 读取偏好失败可在专注页重试，快速保存时会话失效清空输入',async({page,context,baseURL})=>{
  const {mock,state}=fixture()
  await mock(context,baseURL!)
  await page.route('**/preferences?*',r=>r.fulfill({status:400,json:{code:'offline'}}),{times:1})
  await page.goto('./#/focus')
  await page.getByText('站主登录').click()
  await page.getByText('重试读取计时偏好').click()
  await page.getByRole('timer').dblclick()
  await page.keyboard.type('38')
  state.expired=true
  await page.keyboard.press('Enter')
  await expect(page.getByText('站主登录')).toBeVisible()
  await expect(page.locator('dialog,.workspace')).toHaveCount(0)
  await expect.poll(()=>state.logouts).toBe(1)
})

test('模拟 PKCE、两个独立环境回读、冲突和多标签退出',async ({page,context,browser,baseURL})=>{
  const {mock,state}=fixture()
  await mock(context,baseURL!)
  await page.goto('./#/account')
  await expect(page.locator('.workspace')).toHaveCount(0)
  await page.getByText('站主登录').click()
  const zone=page.getByLabel('工作时区')
  await expect(zone).toBeVisible()
  expect(state.challenge && state.verified).toBe(true)
  expect(state.redirect).toBe(baseURL)
  await expect(page).toHaveURL(baseURL+'#/account')
  await expect(zone).toHaveValue(await page.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone))
  await zone.selectOption('Asia/Shanghai')
  await page.getByLabel('默认搜索平台').selectOption('PubMed')
  await page.getByText('保存偏好').click()
  await expect(page.getByRole('status')).toHaveText('已同步')
  const other=await browser.newContext({timezoneId:'America/New_York'})
  await mock(other,baseURL!)
  const b=await other.newPage()
  await b.goto(baseURL+'#/account')
  await b.getByText('站主登录').click()
  await expect(b.getByLabel('工作时区')).toHaveValue('Asia/Shanghai')
  await expect(b.getByLabel('默认搜索平台')).toHaveValue('PubMed')
  await b.getByLabel('工作时区').selectOption('UTC')
  await b.getByText('保存偏好').click()
  await expect(b.getByRole('status')).toHaveText('已同步')
  await other.close()
  await zone.selectOption('Asia/Tokyo')
  await page.getByText('保存偏好').click()
  await expect(page.getByText('加载远端版本')).toBeVisible()
  await expect(zone).toHaveValue('Asia/Tokyo')
  await page.getByText('加载远端版本').click()
  await expect(zone).toHaveValue('UTC')
  const tab=await context.newPage()
  await tab.goto(baseURL!)
  await expect(tab.getByLabel('学术搜索平台')).toHaveValue('PubMed')
  await page.reload()
  await expect(zone).toHaveValue('UTC')
  await zone.selectOption('Asia/Tokyo')
  page.once('dialog',d=>d.dismiss())
  await page.getByText('退出',{exact:true}).click()
  await expect(zone).toHaveValue('Asia/Tokyo')
  page.once('dialog',d=>d.accept())
  await page.getByText('退出',{exact:true}).click()
  await expect.poll(()=>state.logouts).toBe(1)
  for (const view of [tab,page]) {
    await expect(view.locator('.workspace')).toHaveCount(0)
    await expect(view.getByText('站主登录')).toBeVisible()
    await view.reload()
    await expect(view.getByText('站主登录')).toBeVisible()
    await expect(view.locator('.workspace')).toHaveCount(0)
  }
  await page.goBack()
  await expect(page.getByText('站主登录')).toBeVisible()
  expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain('demo-access')
})

test('T11 访客与非站主逐项直达私人路由，仅见公开收藏',async({page,context,baseURL})=>{
  const {mock,state,git}=fixture()
  state.allowed=false
  await mock(context,baseURL!)
  const routes=['/','/account','/notes','/focus','/tasks','/tasks/future','/tasks/all','/tasks/done','/tasks/projects','/deadlines','/bookmarks']
  for (const [index,route] of routes.entries()) {
    // 每次重新载入文档，避免仅切换 hash 时沿用上一轮的未授权提示。
    await page.goto('./?case='+index+'#'+route)
    await expect(page.locator('.bookmark')).toHaveCount(22)
    await expect(page.locator('.workspace')).toHaveCount(0)
    await page.getByText('站主登录').click()
    await expect(page.getByText(/未获站主授权/)).toBeVisible()
    await expect.poll(()=>state.logouts).toBe(index+1)
    await expect.poll(()=>page.evaluate(()=>Object.keys(localStorage)
      .filter(key=>key.startsWith('workbench:') && !key.endsWith(':exit')).length)).toBe(0)
    await expect(page.locator('.workspace,textarea,.clock,.sort-handle')).toHaveCount(0)
    await expect(page.getByRole('button',{name:'编辑收藏'})).toHaveCount(0)
    await expect(page.locator('.bookmark')).toHaveCount(22)
  }
  expect(state.reads+git.state.puts).toBe(0)
})

test('未验证、非站主、拒绝授权与站外路径均仅显示公开内容',async ({page,context,baseURL})=>{
  const {mock,state}=fixture()
  await mock(context,baseURL!)
  let resume!:()=>void
  state.hold=new Promise<void>(done=>{resume=done})
  state.allowed=false
  await page.goto('./#/tasks')
  state.enabled=false
  await page.getByText('站主登录').click()
  await expect(page.getByText(/尚未启用/)).toBeVisible()
  await expect(page.locator('.bookmark')).toHaveCount(22)
  state.enabled=true
  await page.getByText('站主登录').click()
  await expect.poll(()=>state.verified).toBe(true)
  await expect(page.locator('.bookmark')).toHaveCount(22)
  await expect(page.locator('.workspace')).toHaveCount(0)
  await page.setViewportSize({width:390,height:844})
  resume()
  await expect(page.getByText(/未获站主授权/)).toBeVisible()
  expect(state.reads).toBe(0)
  await page.goto('./?error=denied#error_description=sample')
  await expect(page.getByText(/登录未完成/)).toBeVisible()
  await expect(page).toHaveURL(baseURL!)
  await page.setViewportSize({width:1366,height:768})
  await page.goto('./#//example.test')
  state.allowed=true
  await page.getByText('站主登录').click()
  await expect(page.locator('.desk')).toBeVisible()
  await expect(page).toHaveURL(baseURL+'#/')
  state.allowed=false
  await page.reload()
  await expect(page.getByText(/未获站主授权/)).toBeVisible()
  await expect(page.locator('.workspace')).toHaveCount(0)
})

test('其他标签退出后，迟到的身份查询不能重新打开工作台',async ({context,page,baseURL})=>{
  const {mock,state}=fixture()
  await mock(context,baseURL!)
  await page.goto('./')
  await page.getByText('站主登录').click()
  await expect(page.locator('.workspace')).toBeVisible()
  let resume!:()=>void
  state.hold=new Promise<void>(done=>{resume=done})
  const tab=await context.newPage()
  const request=tab.waitForRequest('**/rpc/is_site_owner')
  await tab.goto(baseURL+'#/account')
  await request
  await page.getByText('退出',{exact:true}).click()
  await expect.poll(()=>state.logouts).toBe(1)
  await expect(tab).toHaveURL(baseURL!)
  resume()
  await expect(tab.locator('.bookmark')).toHaveCount(22)
  await expect(tab.locator('.workspace')).toHaveCount(0)
  await tab.reload()
  await expect(tab.getByText('站主登录')).toBeVisible()
})

test('保存时收到会话过期响应，立即退出所有标签，清理未提交的偏好',async ({context,page,baseURL})=>{
  const {mock,state}=fixture()
  await mock(context,baseURL!)
  await page.goto('./#/account')
  await page.getByText('站主登录').click()
  await expect(page.getByLabel('工作时区')).toBeVisible()
  const peer=await context.newPage()
  await peer.goto(baseURL+'#/account')
  await expect(peer.getByLabel('工作时区')).toBeVisible()
  await press(peer,'扫雷')
  await peer.locator('#ms-0').click()
  await page.getByLabel('默认搜索平台').selectOption('arXiv')
  state.expired=true
  await page.getByText('保存偏好').click()
  await expect.poll(()=>state.logouts).toBe(1)
  for (const tab of [page,peer]) {
    await expect(tab.locator('.workspace,.ms-window')).toHaveCount(0)
    await expect(tab.getByText('站主登录')).toBeVisible()
    await expect(tab).toHaveURL(baseURL!)
    await tab.reload()
    await expect(tab.getByText('站主登录')).toBeVisible()
    expect(await tab.evaluate(()=>JSON.stringify(localStorage))).not.toContain('demo-access')
  }
})

test('页面进入后退缓存立即卸载，恢复前重新确认站主身份',async ({context,page,baseURL})=>{
  const {mock,state}=fixture()
  await mock(context,baseURL!)
  await page.goto('./#/account')
  await page.getByText('站主登录').click()
  await expect(page.getByLabel('工作时区')).toBeVisible()
  await press(page,'扫雷')
  await page.locator('#ms-0').click()
  const reads=state.reads
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})))
  await expect(page.locator('.workspace')).toHaveCount(0)
  await expect(page.locator('.ms-window')).toHaveCount(0)
  state.allowed=false
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})))
  await expect(page.getByText(/未获站主授权/)).toBeVisible()
  expect(state.reads).toBe(reads)
  await expect(page.locator('.workspace')).toHaveCount(0)
})

type View=import('@playwright/test').Page
const press=(page:View,name:string)=>page.getByRole('button',{name,exact:true}).click()
async function openManager(page:View,root:string,mock:ReturnType<typeof fixture>['mock']) {
  await mock(page.context(),root)
  await page.goto(root+'#/bookmarks')
  await page.getByText('站主登录').click()
  await press(page,'编辑收藏')
  await expect(page.locator('.entry')).toHaveCount(22)
}
async function rename(page:View,old:string,name:string) {
  await press(page,'编辑 '+old)
  await page.getByLabel('收藏名称').fill(name)
  await press(page,'保存修改')
  await expect(page.getByText(/仅存于本机，尚未发布/)).toBeVisible()
}
async function publish(page:View) {
  await press(page,'发布更新')
  await expect(page.getByRole('dialog').locator('pre').last()).toContainText('schemaVersion')
  await press(page,'确认发布')
}

test('P4 编辑、分类迁移、校验、草稿恢复、退出取舍',async({page,context,baseURL})=>{
  const {mock,git}=fixture()
  const firstBookmark=git.state.repo.catalog.bookmarks[0]
  await openManager(page,baseURL!,mock)
  await press(page,'管理分类')
  await press(page,'新建分类')
  await page.getByLabel('分类名称').fill('测试分类')
  await press(page,'保存修改')
  await press(page,'上移 测试分类')
  await expect(page.locator('.entry').nth(6)).toContainText('测试分类')
  await press(page,'编辑 测试分类')
  await page.getByLabel('分类名称').fill('测试乙')
  await press(page,'保存修改')
  await press(page,'收藏条目')
  await press(page,'新增收藏')
  await page.getByLabel('收藏名称').fill('样例一')
  await page.getByLabel('网址').fill(firstBookmark.url.replace(/\/$/,''))
  await page.getByLabel('所属分类').selectOption({label:'测试乙'})
  await press(page,'保存修改')
  await expect(page.getByRole('alert')).toContainText(`已有条目「${firstBookmark.title}」`)
  await page.getByLabel('网址').fill('https://example.org/new')
  await press(page,'保存修改')
  await press(page,'常用 样例一')
  await press(page,'上移 样例一')
  await expect(page.locator('.entry').nth(21)).toContainText('样例一')
  await press(page,'管理分类')
  await press(page,'删除 测试乙')
  await expect(page.getByText('迁移并删除')).toBeDisabled()
  await page.getByLabel(/项收藏迁入/).selectOption('tool')
  await press(page,'迁移并删除')
  await press(page,'收藏条目')
  await expect(page.locator('.entry').nth(21)).toContainText('通用工具')
  await press(page,'删除 样例一')
  await press(page,'确认删除')
  await expect(page.locator('.entry')).toHaveCount(22)
  await rename(page,firstBookmark.title,'仅本机')
  await page.reload()
  await press(page,'草稿预览')
  await expect(page.locator('.bookmark').first()).toContainText('仅本机')
  await press(page,'公开预览')
  await expect(page.locator('.bookmark').first()).toContainText(firstBookmark.title)
  await press(page,'退出')
  await press(page,'取消退出')
  await press(page,'退出')
  await press(page,'先发布')
  await expect(page.getByRole('dialog')).toContainText('仅本机')
  await press(page,'取消')
  await press(page,'退出')
  await press(page,'放弃并退出')
  await expect(page.getByText('站主登录')).toBeVisible()
  expect(git.state.puts).toBe(0)
  const other=await context.newPage()
  await other.goto(baseURL!+'#/bookmarks')
  await other.getByText('站主登录').click()
  await expect(other.getByText('编辑收藏')).toBeVisible()
  await expect(other.getByText('草稿预览')).toHaveCount(0)
})

test('P4 放弃草稿并退出时清除计时和双标签私人视图',async({page,context,baseURL})=>{
  const {mock,git,state}=fixture()
  await openManager(page,baseURL!,mock)
  await rename(page,git.state.repo.catalog.bookmarks[0].title,'仅用于退出检查')
  const peer=await context.newPage()
  await peer.goto(baseURL+'#/focus')
  await press(peer,'开始')
  await expect(peer.getByRole('button',{name:'暂停'})).toBeVisible()
  const counts=()=>page.evaluate(()=>new Promise<number[]>((resolve,reject)=>{
    const open=indexedDB.open('workbench-device')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result
      const tx=db.transaction(['drafts','timers'])
      const drafts=tx.objectStore('drafts').count()
      const timers=tx.objectStore('timers').count()
      tx.oncomplete=()=>resolve([drafts.result,timers.result])
      tx.onabort=()=>reject(tx.error)
      db.close()
    }
  }))
  await expect.poll(counts).toEqual([1,1])
  await press(page,'退出')
  await press(page,'放弃并退出')
  await expect.poll(()=>state.logouts).toBe(1)
  await expect.poll(counts).toEqual([0,0])
  for (const tab of [page,peer]) {
    await expect(tab.getByText('站主登录',{exact:true})).toBeVisible()
    await expect(tab.locator('.workspace')).toHaveCount(0)
    await tab.reload()
    await expect(tab.locator('.bookmark')).toHaveCount(22)
    await expect(tab.getByText('仅用于退出检查')).toHaveCount(0)
    await expect(tab.getByRole('timer')).toHaveCount(0)
  }
  expect(git.state.puts).toBe(0)
})

test('P4 T08 部署后三方公开页面才更新，后续修订仅留在 A',async({page:a,browser,baseURL})=>{
  const {mock,git:{state:g}}=fixture()
  const b=await browser.newPage()
  const c=await browser.newPage()
  const original=g.online.catalog.bookmarks[0].title
  const confirmed='本轮确认的标题'
  const later='下一轮待发布的标题'
  const first=(p:View)=>p.locator('.bookmark').first()
  // 三个独立上下文共用同一份模拟 Pages 文件，提交到仓库不会立即替换它。
  for (const p of [a,b,c]) {
    await p.route(baseURL+'data/bookmarks.json',route=>route.fulfill({json:g.online.catalog}))
  }
  await openManager(a,baseURL!,mock)
  await openManager(b,baseURL!,mock)
  await c.context().route('**/*',route=>route.request().url().startsWith(baseURL!)?route.continue():route.abort())
  await rename(a,original,confirmed)
  await a.reload()
  await press(a,'草稿预览')
  await expect(first(a)).toHaveAttribute('title',confirmed)
  await b.reload()
  await c.goto(baseURL!)
  await expect(first(b)).toHaveAttribute('title',original)
  await expect(b.getByRole('button',{name:'编辑收藏'})).toBeEnabled()
  await expect(b.getByRole('button',{name:'草稿预览'})).toHaveCount(0)
  await expect(first(c)).toHaveAttribute('title',original)
  expect(g.puts).toBe(0)

  await publish(a)
  await expect(a.getByText('已提交，部署中')).toBeVisible()
  await press(a,'编辑收藏')
  await rename(a,confirmed,later)
  await a.reload()
  await press(a,'核对状态')
  await expect(a.getByText(/等待线上核对/)).toBeVisible()
  await expect(first(a)).toHaveAttribute('title',original)
  await press(b,'编辑收藏')
  await expect(b.locator('.entry').first()).toContainText(confirmed)
  await press(b,'公开预览')
  await expect(first(b)).toHaveAttribute('title',original)
  await c.reload()
  await expect(first(c)).toHaveAttribute('title',original)

  g.result='success'
  g.online=structuredClone(g.repo)
  await press(a,'核对状态')
  await expect(a.getByText('已发布',{exact:true})).toBeVisible()
  await press(b,'核对线上版本')
  await c.reload()
  for (const p of [a,b,c]) await expect(first(p)).toHaveAttribute('title',confirmed)
  await expect(c.locator('.workspace')).toHaveCount(0)
  await expect(b.getByText(/仅存于本机/)).toHaveCount(0)
  await a.reload()
  await expect(a.getByText(/仅存于本机，尚未发布 · 修订 2/)).toBeVisible()
  await press(a,'草稿预览')
  await expect(first(a)).toHaveAttribute('title',later)
  expect(g.puts).toBe(1)
  await b.close()
  await c.close()
})

test('P4 发布快照只提交一次，核对结果必须属于当前基线',async({page,baseURL})=>{
  const {mock,state,git:{state:g}}=fixture()
  const previous=structuredClone(g.repo)
  g.result='success'
  await openManager(page,baseURL!,mock)
  await press(page,'核对线上版本')
  const oldReport=page.getByText(/提交 11111111 · 工作流/)
  await expect(oldReport).toBeVisible()
  await rename(page,previous.catalog.bookmarks[0].title,'确认版本')
  await press(page,'发布更新')
  const snapshot=JSON.parse(await page.getByRole('dialog').locator('pre').last().innerText())
  let submissions=0
  page.on('request',r=>{
    if (r.method()==='POST' && r.url().endsWith('/bookmarks-publish')) submissions++
  })
  await page.getByRole('button',{name:'确认发布'}).evaluate(button=>{
    if (!(button instanceof HTMLButtonElement)) throw Error('未找到确认按钮')
    button.click()
    button.click()
  })
  await expect(page.getByText('已提交，部署中',{exact:true})).toBeVisible()
  expect(g.repo.catalog).toEqual(snapshot)
  await expect(page.getByRole('button',{name:'发布更新'})).toHaveCount(0)
  await rename(page,'确认版本','部署期间的本机修改')
  const revision=page.getByText(/仅存于本机，尚未发布 · 修订 2/).locator('time')
  await expect(revision).toBeVisible()
  const editedAt=await revision.getAttribute('datetime')
  expect(editedAt).toBeTruthy()
  for (const partial of [{catalog:previous.catalog},{blobSha:previous.blobSha}]) {
    g.online={...g.repo,...partial}
    await press(page,'核对状态')
    await expect(page.getByText(/等待线上核对/)).toBeVisible()
    await expect(page.getByRole('button',{name:'核对状态'})).toBeEnabled()
  }
  g.online={...g.repo}
  await press(page,'核对状态')
  await expect(page.getByText('已发布',{exact:true})).toBeVisible()
  await expect(oldReport).toHaveCount(0)
  await expect(revision).toHaveAttribute('datetime',editedAt!)
  let allowPreferences!:()=>void
  state.preferences=new Promise<void>(resolve=>{allowPreferences=resolve})
  await page.reload()
  await expect(page.getByText(/基线 bbbbbbbb · 与公开内容一致/)).toBeVisible()
  await expect(page.getByText(/仅存于本机，尚未发布 · 修订 2/)).toBeVisible()
  await expect(revision).toHaveCount(0)
  allowPreferences()
  await expect(revision).toHaveAttribute('datetime',editedAt!)
  await press(page,'草稿预览')
  await expect(page.locator('.bookmark').first()).toContainText('部署期间的本机修改')
  expect(g.repo.catalog).toEqual(snapshot)
  expect(submissions).toBe(1)
  expect(g.puts).toBe(1)
})

test('P4 旧版已被 409 拒绝，回读延迟时只允许核对，不能重发',async({page,baseURL})=>{
  const {mock,git:{state:g}}=fixture()
  await openManager(page,baseURL!,mock)
  await rename(page,g.repo.catalog.bookmarks[0].title,'待核对的本机稿')
  let requests=0
  await page.route('**/functions/v1/bookmarks-publish',route=>{
    requests++
    return route.fulfill({status:409,json:{error:'conflict'}})
  })
  await publish(page)
  await expect(page.getByText(/旧版已被拒绝/)).toBeVisible()
  await page.reload()
  await expect(page.getByText(/旧版已被拒绝/)).toBeVisible()
  await expect(page.getByRole('button',{name:'发布更新'})).toHaveCount(0)
  const newer=structuredClone(g.repo.catalog)
  newer.bookmarks[0].title='仓库新标题'
  Object.assign(g.repo,{catalog:newer,commitSha:'2'.repeat(40),blobSha:'b'.repeat(40)})
  await press(page,'核对状态')
  await expect(page.locator('.conflict pre')).toContainText('待核对的本机稿')
  await expect(page.locator('.conflict pre')).toContainText('仓库新标题')
  expect(requests).toBe(1)
  expect(g.puts).toBe(0)
})

test('P4 发布后暂读到上一提交应保持跟踪，真正的新提交需处理冲突',async({page,baseURL})=>{
  const {mock,git:{state:g}}=fixture()
  const old=structuredClone(g.repo)
  await openManager(page,baseURL!,mock)
  await rename(page,old.catalog.bookmarks[0].title,'发布版本')
  await publish(page)
  await expect(page.getByText('已提交，部署中')).toBeVisible()
  const target=structuredClone(g.repo)
  await rename(page,'发布版本','尚未发布的修改')
  Object.assign(g.repo,old)
  await page.reload()
  await press(page,'核对状态')
  await expect(page.getByText(/仍返回提交前版本/)).toBeVisible()
  await expect(page.getByRole('heading',{name:/版本冲突/})).toHaveCount(0)
  await expect(page.getByText(/基线 bbbbbbbb/)).toBeVisible()
  const newer=structuredClone(target)
  newer.catalog.bookmarks[0].title='另一端更新'
  Object.assign(g.repo,newer,{commitSha:'3'.repeat(40),blobSha:'c'.repeat(40)})
  await press(page,'核对状态')
  await expect(page.getByRole('heading',{name:/仓库新版 cccccccc/})).toBeVisible()
  await expect(page.locator('.conflict pre')).toContainText('尚未发布的修改')
  await press(page,'采用仓库')
  await press(page,'应用选择并重新预览')
  await expect(page.locator('.bookmark').first()).toContainText('另一端更新')
  await expect(page.getByRole('button',{name:'发布更新'})).toHaveCount(0)
  expect(g.puts).toBe(1)
})

test('P4 T10 回包丢失且仓库暂时返回旧版，刷新核对已提交快照，不重发',async({page,baseURL})=>{
  const {mock,git:{state:g}}=fixture()
  const old=structuredClone(g.repo)
  await openManager(page,baseURL!,mock)
  await rename(page,old.catalog.bookmarks[0].title,'已写入的快照')
  const requests:string[]=[]
  page.on('request',r=>{
    if (r.url().includes('/functions/v1/bookmarks-')) requests.push(r.method())
  })
  g.lose=true
  await page.route('**/functions/v1/bookmarks-base',route=>route.fulfill({
    json:{...old,online:old,publishEnabled:true},
  }),{times:1})
  await publish(page)
  await expect(page.getByText(/提交结果未知，仓库暂未显示本次提交/)).toBeVisible()
  expect(requests).toEqual(['POST','GET'])
  await expect(page.getByRole('button',{name:'发布更新'})).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('已提交，部署中')).toBeVisible()
  await expect(page.getByText(/基线 bbbbbbbb/)).toBeVisible()
  await expect(page.getByText('已发布',{exact:true})).toHaveCount(0)
  g.online=structuredClone(g.repo)
  await press(page,'核对状态')
  await expect(page.getByText('已发布',{exact:true})).toBeVisible()
  expect(requests.filter(m=>m==='POST')).toHaveLength(1)
  expect(g.puts).toBe(1)
})

test('P4 T10 结果未知时另有新提交，转入冲突并遵守最新写入开关',async({page,baseURL})=>{
  const {mock,state,git:{state:g}}=fixture()
  await openManager(page,baseURL!,mock)
  await rename(page,g.repo.catalog.bookmarks[0].title,'本机确认稿')
  g.lose=true
  await page.route('**/functions/v1/bookmarks-base',route=>route.abort('timedout'),{times:1})
  await publish(page)
  await expect(page.getByText(/提交结果未知，请先核对仓库/)).toBeVisible()
  expect(g.puts).toBe(1)
  const newer=structuredClone(g.repo.catalog)
  newer.bookmarks[0].title='另一端已更新'
  Object.assign(g.repo,{catalog:newer,commitSha:'3'.repeat(40),blobSha:'c'.repeat(40)})
  state.publishEnabled=false
  await press(page,'核对状态')
  await expect(page.getByRole('heading',{name:/仓库新版 cccccccc/})).toBeVisible()
  await expect(page.locator('.conflict pre')).toContainText('本机确认稿')
  await expect(page.locator('.conflict pre')).toContainText('另一端已更新')
  await press(page,'采用本机')
  await press(page,'应用选择并重新预览')
  await expect(page.getByText(/仓库只读/)).toBeVisible()
  await expect(page.getByRole('button',{name:'发布更新'})).toHaveCount(0)
  expect(g.puts).toBe(1)
  expect(g.repo.catalog).toEqual(newer)
})

test('P4 T10 提交失败且核对中断，恢复联网后重新确认，部署重跑不重复写入',async({page,baseURL})=>{
  const {mock,git:{state:g}}=fixture()
  await openManager(page,baseURL!,mock)
  const original=structuredClone(g.repo)
  await rename(page,original.catalog.bookmarks[0].title,'重试样本')
  let submissions=0
  page.on('request',r=>{
    if (r.method()==='POST' && r.url().endsWith('/bookmarks-publish')) submissions++
  })
  g.fail=true
  await page.route('**/functions/v1/bookmarks-base',route=>route.abort('timedout'),{times:2})
  const failed=page.waitForResponse(r=>r.url().endsWith('/bookmarks-publish'))
  await publish(page)
  expect((await failed).status()).toBe(502)
  await expect(page.getByText(/提交结果未知，请先核对仓库/)).toBeVisible()
  await page.reload()
  await expect(page.getByText(/仓库暂时无法读取/)).toBeVisible()
  await expect(page.getByRole('button',{name:'发布更新'})).toHaveCount(0)
  await press(page,'核对状态')
  await expect(page.getByText(/提交失败，仓库基线未变/)).toBeVisible()
  await expect(page.getByRole('button',{name:'发布更新'})).toBeEnabled()
  expect(g.repo).toEqual(original)
  expect(g.puts).toBe(0)
  g.fail=false
  await publish(page)
  await expect(page.getByText('已提交，部署中')).toBeVisible()
  const target=structuredClone(g.repo)
  expect(target.catalog.bookmarks.filter(b=>b.title==='重试样本')).toHaveLength(1)
  expect(target.catalog.bookmarks).toHaveLength(original.catalog.bookmarks.length)
  await press(page,'编辑收藏')
  await rename(page,'重试样本','部署期间另存')
  await page.reload()
  g.result='failure'
  await press(page,'核对状态')
  await expect(page.getByText(/部署失败/)).toBeVisible()
  const run=page.getByRole('link',{name:/在 Actions/})
  await expect(run).toHaveAttribute('href','https://github.com/yang14-desk/self-website/actions/runs/25')
  await page.route('**/functions/v1/bookmarks-status*',route=>route.abort('timedout'),{times:1})
  await press(page,'核对状态')
  await expect(page.getByText(/部署状态待核对/)).toBeVisible()
  await expect(run).toHaveCount(0)
  await expect(page.getByRole('button',{name:'发布更新'})).toHaveCount(0)
  await page.route('**/functions/v1/bookmarks-status*',route=>route.fulfill({
    json:{current:true,state:'failed',runId:25,online:null},
  }),{times:1})
  await press(page,'核对状态')
  await expect(page.getByText(/线上版本待核对/)).toBeVisible()
  await expect(run).toHaveCount(0)
  for (const result of ['failure','pending','success']) {
    g.result=result
    await press(page,'核对状态')
    await expect(page.getByRole('button',{name:'核对状态'})).toBeEnabled()
    await expect(run).toHaveCount(result==='failure'?1:0)
    await expect(page.getByText('已发布',{exact:true})).toHaveCount(0)
    expect(g.repo).toEqual(target)
  }
  await expect(page.getByText(/工作流成功，等待线上核对/)).toBeVisible()
  g.online=target
  await press(page,'核对状态')
  await expect(page.getByText('已发布',{exact:true})).toBeVisible()
  await expect(page.getByText(/仅存于本机，尚未发布 · 修订 2/)).toBeVisible()
  await press(page,'草稿预览')
  await expect(page.locator('.bookmark').first()).toContainText('部署期间另存')
  await press(page,'公开预览')
  await expect(page.locator('.bookmark').first()).toContainText('重试样本')
  expect(submissions).toBe(2)
  expect(g.puts).toBe(1)
  expect(g.repo).toEqual(target)
})

test('P4 双端旧版冲突、失败重试、丢包核对、部署后保留后续编辑',async({page:a,browser,baseURL})=>{
  test.setTimeout(60000)
  const {mock,git:{state:g}}=fixture()
  const firstBookmark=g.repo.catalog.bookmarks[0]
  const b=await browser.newPage()
  await openManager(a,baseURL!,mock)
  await openManager(b,baseURL!,mock)
  await rename(a,firstBookmark.title,'A 新版')
  await expect(b.locator('.entry').first()).toContainText(firstBookmark.title)
  await rename(b,firstBookmark.title,'B 旧稿')
  g.fail=true
  await publish(a)
  await expect(a.getByText(/提交结果未知，仓库暂未显示本次提交/)).toBeVisible()
  await press(a,'核对状态')
  await expect(a.getByText(/提交失败，仓库基线未变/)).toBeVisible()
  expect(g.puts).toBe(0)
  g.fail=false
  g.lose=true
  await publish(a)
  await expect(a.getByText('已提交，部署中')).toBeVisible()
  expect(g.puts).toBe(1)
  expect(g.repo.catalog.bookmarks[0].title).toBe('A 新版')
  g.lose=false
  await rename(a,'A 新版','后续修改')
  await a.reload()
  await press(a,'核对状态')
  await expect(a.getByText(/等待线上核对/)).toBeVisible()
  g.result='failure'
  await press(a,'核对状态')
  await expect(a.getByText(/部署失败/)).toBeVisible()
  await expect(a.getByText(/在 Actions/)).toBeVisible()
  g.head='9'.repeat(40)
  await press(a,'核对状态')
  await expect(a.getByText(/请勿重跑旧部署/)).toBeVisible()
  await expect(a.getByText(/在 Actions/)).toHaveCount(0)
  g.result='success'
  g.online={...g.repo,commitSha:g.head}
  await press(a,'核对状态')
  await expect(a.getByText('已发布',{exact:true})).toBeVisible()
  await press(a,'草稿预览')
  await expect(a.locator('.bookmark').first()).toContainText('后续修改')
  await press(a,'公开预览')
  await expect(a.locator('.bookmark').first()).toContainText('A 新版')
  await b.reload()
  await press(b,'核对线上版本')
  await expect(b.getByText(/提交 11111111/)).toBeVisible()
  await publish(b)
  await expect(b.getByText(/仓库已有新版/)).toBeVisible()
  await expect(b.getByText(/提交 11111111/)).toHaveCount(0)
  expect(g.puts).toBe(1)
  await b.reload()
  await expect(b.getByText(/仅存于本机，尚未发布/)).toBeVisible()
  await expect(b.getByRole('button',{name:'应用选择并重新预览'})).toBeVisible()
  await expect(b.getByRole('button',{name:'发布更新'})).toHaveCount(0)
  const versions=b.locator('.conflict pre')
  for (const text of [firstBookmark.id,firstBookmark.title,'A 新版','B 旧稿']) {
    await expect(versions).toContainText(text)
  }
  await press(b,'应用选择并重新预览')
  await expect(b.getByRole('alert')).toContainText('逐项选择')
  await press(b,'采用本机')
  await press(b,'应用选择并重新预览')
  await expect(b.getByText('发布更新')).toBeVisible()
  await expect(b.locator('.bookmark').first()).toContainText('B 旧稿')
  await expect(b.getByText(/基线 bbbbbbbb/)).toBeVisible()
  await press(b,'发布更新')
  const diff=b.getByRole('dialog').locator('details').last()
  await diff.locator('summary').click()
  await expect(diff).toContainText('A 新版')
  await expect(diff).toContainText('B 旧稿')
  await press(b,'取消')
  expect(g.puts).toBe(1)
  await publish(b)
  await expect(b.getByText('已提交，部署中')).toBeVisible()
  expect(g.puts).toBe(2)
  expect(g.repo.catalog.bookmarks[0].title).toBe('B 旧稿')
  await b.close()
})

test('P4 存储失败保留输入、会话失效、仅原站主恢复',async({page,baseURL})=>{
  const {mock,state,git}=fixture()
  const firstBookmark=git.state.repo.catalog.bookmarks[0]
  await openManager(page,baseURL!,mock)
  await page.evaluate(()=>{
    const put=IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put=function(value,key) {
      if (this.name==='drafts') {
        IDBObjectStore.prototype.put=put
        throw new DOMException('模拟写入失败','QuotaExceededError')
      }
      return put.call(this,value,key)
    }
  })
  await press(page,`编辑 ${firstBookmark.title}`)
  await page.getByLabel('收藏名称').fill('待恢复样例')
  await press(page,'保存修改')
  await expect(page.getByRole('alert')).toContainText('本机保存失败')
  await expect(page.getByText('发布更新')).toHaveCount(0)
  await expect(page.locator('.entry').first()).toContainText('待恢复样例')
  await press(page,'重试保存')
  await expect(page.getByText(/仅存于本机/)).toBeVisible()
  await page.setViewportSize({width:360,height:800})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(360)
  await page.setViewportSize({width:1366,height:768})
  await page.getByText('专注',{exact:true}).click()
  await press(page,'开始')
  await expect(page.getByText('暂停')).toBeVisible()
  await page.getByRole('navigation').getByText('账号').click()
  await page.getByLabel('默认搜索平台').selectOption('PubMed')
  state.expired=true
  await press(page,'保存偏好')
  await expect.poll(()=>state.logouts).toBe(1)
  await expect(page.getByText('站主登录')).toBeVisible()
  await expect(page.locator('.workspace')).toHaveCount(0)
  state.expired=false
  for (const id of ['another-owner','demo-user']) {
    state.user=id
    await page.goto(baseURL+'#/bookmarks')
    await page.getByText('站主登录').click()
    await expect(page.getByText('编辑收藏')).toBeEnabled()
    if (id==='another-owner') {
      await expect(page.getByText('草稿预览')).toHaveCount(0)
      await press(page,'退出')
      await expect.poll(()=>state.logouts).toBe(2)
    } else {
      await press(page,'草稿预览')
      await expect(page.locator('.bookmark').first()).toContainText('待恢复样例')
      await page.getByRole('navigation').getByText('专注').click()
      await expect(page.getByText('开始',{exact:true})).toBeVisible()
    }
  }
  expect(git.state.puts).toBe(0)
})

test('P4 只读基线和状态可查，恢复保留旧基线，禁止发布',async({page,baseURL})=>{
  const {mock,git,state}=fixture()
  const firstBookmark=git.state.repo.catalog.bookmarks[0]
  state.publishEnabled=false
  git.state.result='success'
  await openManager(page,baseURL!,mock)
  await expect(page.getByText(/仓库只读/)).toBeVisible()
  await press(page,'核对线上版本')
  await expect(page.getByText(/工作流 25 成功/)).toContainText('线上版本与基线一致')
  await rename(page,firstBookmark.title,'草稿标题')
  await expect(page.getByText('发布更新')).toHaveCount(0)
  git.state.repo.blobSha='b'.repeat(40)
  git.state.repo.commitSha='2'.repeat(40)
  git.state.repo.catalog=structuredClone(git.state.repo.catalog)
  git.state.repo.catalog.bookmarks[0].title='独立新版'
  git.state.online={...git.state.repo}
  await page.reload()
  await expect(page.getByText(/仓库只读/)).toBeVisible()
  await expect(page.getByText(/基线 aaaaaaaa/)).toContainText('与公开内容不同')
  await expect(page.locator('.bookmark').first()).toContainText('独立新版')
  await press(page,'草稿预览')
  await expect(page.locator('.bookmark').first()).toContainText('草稿标题')
  await expect(page.getByText('发布更新')).toHaveCount(0)
  await press(page,'退出')
  await expect(page.getByText('先发布')).toHaveCount(0)
  await press(page,'取消退出')
  expect(git.state.puts).toBe(0)
})

test('P15 排序失败、重试、跨范围撤销与旧标签保护',async({page,context,baseURL})=>{
  test.setTimeout(60000)
  const {mock,git:{state:g}}=fixture()
  const [first,second]=g.repo.catalog.bookmarks
  await openManager(page,baseURL!,mock)
  const stale=await context.newPage()
  await stale.goto(baseURL+'#/bookmarks')
  await press(stale,'编辑收藏')
  await expect(stale.locator('.entry')).toHaveCount(22)
  await page.evaluate(()=>{
    const put=IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put=function(value,key){
      if (this.name==='drafts') {
        IDBObjectStore.prototype.put=put
        throw new DOMException('模拟写入失败','QuotaExceededError')
      }
      return put.call(this,value,key)
    }
  })
  await press(page,'下移 '+first.title)
  await expect(page.getByRole('alert')).toContainText('本机保存失败')
  await expect(page.locator('.sort-notice')).toBeEmpty()
  await expect(page.locator('.entry').first()).toContainText(second.title)
  await expect(page.locator('.sort-handle').first()).toBeDisabled()
  await press(page,'重试保存')
  await expect(page.getByText(/仅存于本机，尚未发布 · 修订 1/)).toBeVisible()
  await press(page,'管理分类')
  await press(page,'撤销上次排序')
  await expect(page.getByText('发布更新')).toHaveCount(0)
  await press(page,'收藏条目')
  await expect(page.locator('.entry').first()).toContainText(first.title)
  await rename(page,first.title,'保留改名')
  await press(page,'扫雷')
  await page.locator('#ms-40').click()
  await page.keyboard.press('Escape')
  await press(page,'下移 保留改名')
  await press(page,'草稿预览')
  await press(page,'编辑收藏')
  await press(page,'撤销上次排序')
  await expect(page.locator('.entry').first()).toContainText('保留改名')
  await press(stale,'下移 '+second.title)
  await expect(stale.getByRole('alert')).toContainText('其他标签')
  await expect(stale.locator('.sort-handle').first()).toBeDisabled()
  await expect(stale.locator('.sort-notice')).toBeEmpty()
  await stale.reload()
  await press(stale,'草稿预览')
  await expect(stale.locator('.bookmark').first()).toContainText('保留改名')
  expect(g.puts).toBe(0)
})

test('P15 未发布隔离、部署失败后核对、继续排序与两端 409',async({page:a,browser,baseURL})=>{
  const {mock,git:{state:g}}=fixture()
  const b=await browser.newPage(),c=await browser.newPage()
  const original=g.online.catalog
  const [one,two,three]=original.bookmarks
  for (const p of [a,b,c]) {
    await p.route(baseURL+'data/bookmarks.json',route=>route.fulfill({json:g.online.catalog}))
  }
  await openManager(a,baseURL!,mock)
  await openManager(b,baseURL!,mock)
  await a.locator('.sort-handle').first().press('Alt+ArrowDown')
  await expect(a.locator('summary').last()).toContainText('内容修改 0 · 删除 0 · 顺序已调整')
  await press(a,'管理分类')
  await a.locator('.sort-handle').first().press('Alt+ArrowDown')
  await expect(a.getByText(/尚未发布 · 修订 2/)).toBeVisible()
  await a.reload()
  await press(a,'草稿预览')
  await expect(a.locator('.bookmark').first()).toContainText(two.title)
  await expect(b.locator('.entry').first()).toContainText(one.title)
  await c.goto(baseURL!)
  await expect(c.locator('.bookmark').first()).toContainText(one.title)
  await expect(c.locator('.sort-handle')).toHaveCount(0)
  expect(g.puts).toBe(0)
  await press(b,'下移 '+two.title)
  g.fail=true
  await publish(a)
  await expect(a.getByText(/提交结果未知，仓库暂未显示本次提交/)).toBeVisible()
  await press(a,'编辑收藏')
  await expect(a.locator('.sort-handle').first()).toBeDisabled()
  await expect(a.getByRole('button',{name:'发布更新'})).toHaveCount(0)
  await press(a,'核对状态')
  await expect(a.getByText(/提交失败，仓库基线未变/)).toBeVisible()
  g.fail=false
  await publish(a)
  await expect(a.getByText('已提交，部署中')).toBeVisible()
  const snapshot=structuredClone(g.repo)
  await press(a,'编辑收藏')
  await expect(a.getByRole('button',{name:'撤销上次排序'})).toBeDisabled()
  await press(a,'下移 '+one.title)
  await expect(a.locator('.entry').nth(1)).toContainText(three.title)
  g.result='failure'
  await press(a,'核对状态')
  await expect(a.getByText(/部署失败/)).toBeVisible()
  expect(g.repo).toEqual(snapshot)
  await c.reload()
  await expect(c.locator('.bookmark').first()).toContainText(one.title)
  g.online=snapshot
  g.result='success'
  await press(a,'核对状态')
  await expect(a.getByText('已发布',{exact:true})).toBeVisible()
  await expect(a.locator('.entry').nth(1)).toContainText(three.title)
  await c.reload()
  await expect(c.locator('.bookmark').first()).toContainText(two.title)
  await expect(c.locator('.quick').first()).toContainText(two.title)
  await expect(c.locator('.bookmark')).toHaveCount(22)
  await expect(c.getByRole('navigation').locator('a[href*="category"]').first()).toContainText(original.categories[1].name)
  await a.getByRole('navigation').getByText('首页').click()
  const preview=snapshot.catalog.bookmarks.slice(0,16)
  await expect(a.locator('.bookmark:visible')).toHaveCount(preview.length)
  await expect(a.locator('.quick')).toHaveCount(8)
  for (const [i,item] of preview.entries())
    await expect(a.locator('.bookmark').nth(i)).toHaveAttribute('href',item.url)
  const rejection=b.waitForResponse(r=>r.url().endsWith('/bookmarks-publish'))
  await publish(b)
  expect((await rejection).status()).toBe(409)
  await expect(b.getByText(/仓库已有新版/)).toBeVisible()
  await expect(b.locator('.sort-handle')).toHaveCount(0)
  await b.locator('.conflict > div').filter({hasText:'需选择'}).getByText('采用本机').click()
  await press(b,'应用选择并重新预览')
  await expect(b.locator('.bookmark')).toHaveCount(22)
  await expect(b.locator('.quick')).toHaveCount(8)
  expect(g.puts).toBe(1)
  await b.close()
  await c.close()
})
