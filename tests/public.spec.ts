import { expect, test } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { parseCatalog } from '../shared/bookmarks.ts'

const source = 'data/bookmarks.json'
const catalog = parseCatalog(JSON.parse(readFileSync(source, 'utf8')))
const pinned = catalog.bookmarks.filter(b => b.favorite).slice(0, 8)
const term = '材料 A+B & 表征'

// 分类切换和滚动会触发延迟加载，只排除构建中确实存在的同站图标。
const icons = new Set(readdirSync('dist/assets').filter(name => /^logo-[\w-]+\.(png|svg)$/.test(name)))
function localIcon(request: import('@playwright/test').Request, baseURL: string) {
  const base = new URL('assets/', baseURL).href
  return request.resourceType() === 'image' && request.url().startsWith(base) &&
    icons.has(request.url().slice(base.length))
}

test.beforeEach(async ({ page, context, baseURL }) => {
  // 新建隔离上下文，阻断认证和其他非站点请求。外部新标签仅核对导航目标。
  await context.route('**/*', route => {
    const request = route.request()
    if (request.url().startsWith(baseURL!)) return route.continue()
    if (request.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: '测试目标' })
    return route.abort()
  })
  await page.goto('./')
  await expect(page.locator('.bookmark')).toHaveCount(catalog.bookmarks.length)
  // 等待常用区首屏图片，避免把延迟加载误算为空搜索或筛选触发的请求。
  await page.locator('.quick img').evaluateAll(items =>
    Promise.all(items.map(item => (item as HTMLImageElement).decode())))
})

test('常用区图标不超出预留空间', async ({page}) => {
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 768 })
    const icons = page.locator('.quick .site-icon img')
    const count = await icons.count()
    test.skip(!count, '当前常用区无图片图标')
    await icons.evaluateAll(items => Promise.all(items.map(item => (item as HTMLImageElement).decode())))
    await expect(icons).toHaveCount(count)
    expect(await icons.evaluateAll(items => items.every(img =>
      img.clientWidth <= img.parentElement!.clientWidth && img.clientHeight <= img.parentElement!.clientHeight
    ))).toBe(true)
  }
})

test('T01 访客、刷新、分类、常用、筛选与新标签', async ({ page, baseURL }) => {
  await expect(page.getByText(/编辑|草稿|便签|发布更新|任务/)).toHaveCount(0)
  await expect(page.locator('.quick .truncate')).toHaveText(pinned.map(b => b.title))
  await page.getByText('站主登录').click()
  await expect(page.getByRole('status')).toContainText('登录服务暂不可用')
  await page.getByText('常用网站', {exact:true}).first().click()
  await expect(page.locator('.bookmark')).toHaveCount(0)
  for (const c of catalog.categories) {
    await page.locator('nav').getByText(c.name).click()
    await expect(page.locator('.collection-head h2')).toContainText(c.name)
    if (c === catalog.categories[0]) await page.reload()
    const expected = catalog.bookmarks.filter(b => b.categoryId === c.id)
    await expect(page.locator('.bookmark')).toHaveCount(expected.length)
    expect(await page.locator('.bookmark').evaluateAll(links => links.map(a => a.getAttribute('href')))).toEqual(expected.map(b => b.url))
  }
  await page.locator('nav').getByText('全部收藏').click()
  await expect(page.locator('.collection-head h2')).toContainText('全部收藏')
  const filter = page.getByLabel('筛选收藏')
  const requests: string[] = []
  page.on('request', r => { if (!localIcon(r, baseURL!)) requests.push(r.url()) })
  await filter.fill('不存在的测试站点')
  await filter.press('Enter')
  await expect(page.getByText('没有匹配的收藏')).toBeVisible()
  await page.getByRole('button', {name:'清空筛选'}).first().click()
  await expect(page.locator('.bookmark')).toHaveCount(catalog.bookmarks.length)
  const first = catalog.bookmarks[0]
  await filter.fill(new URL(first.url).hostname.toUpperCase())
  await expect(page.locator('.bookmark').first()).toHaveAttribute('href', first.url)
  await filter.fill(first.title)
  await expect(page.locator('.bookmark').first()).toHaveAttribute('href', first.url)
  expect(requests).toEqual([])
  const target = page.waitForEvent('popup')
  await page.locator('.bookmark').first().click()
  const opened = await target
  await expect(opened).toHaveURL(new URL(first.url).href)
  await expect(filter).toHaveValue(first.title)
  await opened.close()
  await page.goto('./#/tasks')
  await page.reload()
  await expect(page.locator('.bookmark')).toHaveCount(catalog.bookmarks.length)
  await expect(page.getByText(/编辑|草稿|便签|发布更新|任务/)).toHaveCount(0)
})

test('T02 空输入、回车、点击、四个平台和特殊字符', async ({ page, context, baseURL }) => {
  const input = page.getByLabel('文献关键词')
  const button = page.getByRole('button', {name:'搜索',exact:true})
  const calls: string[] = []
  context.on('request', r => { if (!localIcon(r, baseURL!)) calls.push(r.url()) })
  await input.fill('   ')
  await input.press('Enter')
  await expect(page.getByRole('alert')).toBeVisible()
  await input.fill(term)
  expect(calls).toEqual([])
  expect(context.pages()).toHaveLength(1)
  const query = '%E6%9D%90%E6%96%99+A%2BB+%26+%E8%A1%A8%E5%BE%81'
  for (const [name, url] of [
    ['Google Scholar','https://scholar.google.com/scholar?q='],
    ['PubMed','https://pubmed.ncbi.nlm.nih.gov/?term='],
    ['arXiv','https://arxiv.org/search/?searchtype=all&query='],
    ['Google','https://www.google.com/search?q='],
  ]) {
    await page.getByLabel('学术搜索平台').selectOption(name)
    const target = page.waitForEvent('popup')
    if (name === 'PubMed') await button.click()
    else await input.press('Enter')
    const opened = await target
    await expect(opened).toHaveURL(url + query)
    await opened.close()
  }
  expect(calls).toHaveLength(4)
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0,0])
  await page.reload()
  await expect(input).toHaveValue('')
})

for (const width of [1366,360]) {
  test('访客免登录本地计算、换算及切页清理 '+width, async ({page})=>{
    await page.setViewportSize({width,height:width===360?640:768})
    const menu=page.getByLabel('打开侧栏')
    const launch=page.getByRole('button',{name:'摩尔浓度计算器'})
    const modal=page.getByRole('dialog',{name:'摩尔浓度计算器'})
    const requests:string[]=[]
    page.on('request',r=>{
      if (['xhr','fetch'].includes(r.resourceType())) requests.push(r.url())
    })
    if (width===360) await menu.click()
    await launch.click()
    if (width===360) await expect(page.locator('aside')).toBeHidden()
    await expect(modal.getByLabel('质量',{exact:true})).toBeFocused()
    await modal.getByRole('textbox',{name:'摩尔质量',exact:true}).fill('500')
    await modal.getByLabel('摩尔浓度',{exact:true}).fill('10')
    await modal.getByLabel('溶液终体积',{exact:true}).fill('2')
    await modal.getByRole('button',{name:'计算',exact:true}).click()
    await expect(modal.locator('#mol-mass')).toHaveValue('10')
    await expect(modal.locator('strong')).toHaveText('10 mg')
    await modal.getByLabel('质量单位').selectOption({label:'g'})
    await expect(modal.locator('#mol-mass')).toHaveValue('0.01')
    await expect(modal.locator('strong')).toHaveText('0.01 g')
    expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(width===360?menu:launch).toBeFocused()
    if (width===360) await menu.click()
    await page.locator('nav').getByText('常用网站',{exact:true}).click()
    if (width===360) await menu.click()
    await launch.click()
    await expect(modal.locator('#mol-mw')).toHaveValue('')
    await expect(page.locator('.workspace,.mol-result')).toHaveCount(0)
    expect(requests).toEqual([])
  })
}

test('桌面和窄屏无横向溢出，移动导航可用', async ({ page }) => {
  for (const [width, height] of [[1366,768],[1920,1080],[390,844],[320,640]]) {
    await page.setViewportSize({width,height})
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
  await page.getByLabel('打开侧栏').click()
  await page.locator('nav').getByText(catalog.categories[0].name).click()
  await expect(page.locator('aside')).toBeHidden()
  await expect(page.locator('.collection-head h2')).toContainText(catalog.categories[0].name)
})

test('图标异常回退首字母', async ({ page }) => {
  const index = await page.locator('.bookmark').evaluateAll(cards =>
    cards.findIndex(card => card.querySelector('.site-icon img')))
  test.skip(index < 0, '当前样例无图片图标')
  const link = page.locator('.bookmark').nth(index)
  const title = await link.getAttribute('title')
  await link.locator('img').dispatchEvent('error')
  await expect(link.locator('.initial')).toHaveText(Array.from(title!)[0].toUpperCase())
})

test('正式站子路径、公开密钥与 GitHub 登录回跳，拦截所有网络请求', async ({browser})=>{
  const {project,origin,base,keyHash}=await import('../shared/target')
  const {createHash}=await import('node:crypto')
  const root=origin+base
  const context=await browser.newContext({serviceWorkers:'block',offline:true})
  let correctKey=false
  const unexpected:string[]=[]
  try {
    await context.route('**/*', async route=>{
      const request=route.request(),url=new URL(request.url())
      const path=url.href.startsWith(root)?url.href.slice(root.length):null
      if(path!==null && (!path || /^(data\/bookmarks\.json|assets\/[\w.-]+\.(js|css|svg)|assets\/logo-[\w-]+\.png)$/.test(path))) {
        return route.fulfill({path:'dist/'+(path||'index.html')})
      }
      if(url.origin===project && url.pathname==='/auth/v1/settings'){
        correctKey=createHash('sha256').update(request.headers().apikey||'').digest('hex')===keyHash
        return route.fulfill({json:{external:{github:true}}})
      }
      if(url.origin===project && url.pathname==='/auth/v1/authorize'){
        return route.fulfill({contentType:'text/html',body:'仅检查授权地址'})
      }
      unexpected.push(url.pathname)
      return route.abort()
    })
    const tab=await context.newPage()
    await tab.goto(root)
    await expect(tab.locator('.bookmark')).toHaveCount(catalog.bookmarks.length)
    await tab.getByText('站主登录').click()
    await tab.waitForURL(project+'/auth/v1/authorize?**',{timeout:8000})
    const query=new URL(tab.url()).searchParams
    expect(query.get('provider')).toBe('github')
    expect(query.get('redirect_to')).toBe(root)
    expect(query.get('code_challenge_method')?.toLowerCase()).toBe('s256')
    expect(correctKey).toBe(true)
    expect(unexpected).toEqual([])
  } finally {await context.close()}
})
