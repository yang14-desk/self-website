import { expect, test } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { parseCatalog } from '../shared/bookmarks.ts'

const source = 'data/bookmarks.json'
const catalog = parseCatalog(JSON.parse(readFileSync(source, 'utf8')))
const pinned = catalog.bookmarks.filter(b => b.favorite).slice(0, 8)
const term = '材料 A+B & 表征'

// 分类切换和滚动会触发延迟加载，只排除构建中确实存在的同站图标。
const icons = new Set(readdirSync('dist/assets').filter(name => /^logo-[\w-]+\.(png|svg)$/.test(name)))
const favicon = readdirSync('dist/assets').find(name => /^qingzhi-[\w-]+\.svg$/.test(name))
function localIcon(request: import('@playwright/test').Request, baseURL: string) {
  const base = new URL('assets/', baseURL).href
  if (request.method() !== 'GET') return false
  // Edge 可能在刷新后的筛选阶段才加载标签页图标，类型为 other。
  if (favicon && request.resourceType() === 'other' && request.url() === base + favicon) return true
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

test('晴枝标志与标签页图标共用同一资源，窄屏可收起侧栏返回首页', async ({ page }) => {
  const icon = await page.locator('link[rel="icon"]').evaluate((link: HTMLLinkElement) => link.href)
  const brand = page.getByRole('link', { name: '楊的工作台', exact: true })
  for (const width of [1366, 360]) {
    await page.setViewportSize({ width, height: 768 })
    const image = brand.locator('img')
    await expect(image).toHaveJSProperty('src', icon)
    await image.evaluate((img: HTMLImageElement) => img.decode())
    await expect(image).toHaveCSS('width', '34px')
    await expect(image).toHaveCSS('height', '34px')
  }
  await page.evaluate(() => { location.hash = '#/favorites' })
  await page.getByRole('button', { name: '打开侧栏' }).click()
  await page.locator('aside .brand').click()
  await expect(page).toHaveURL(/#\/$/)
  await expect(page.locator('aside')).toBeHidden()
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

test('P17 冷启动、分包重试、许可、焦点与筛选',async({page})=>{
  const launch=page.getByRole('button',{name:'扫雷',exact:true})
  expect(await page.evaluate(()=>performance.getEntriesByType('resource').some(e=>/Minesweeper-/.test(e.name)))).toBe(false)
  const filter=page.getByLabel('筛选收藏')
  await filter.fill('测试筛选')
  const bundle=/Minesweeper-.*\.js$/
  await page.route(bundle,r=>r.abort())
  await launch.click()
  await expect(page.getByText('重试',{exact:true})).toBeVisible()
  await page.unroute(bundle)
  await page.getByText('重试',{exact:true}).click()
  const grid=page.getByRole('grid')
  await expect(grid).toBeFocused()
  await page.getByLabel('说明与许可').click()
  expect(await page.locator('.ms-panel pre').textContent()).toBe(readFileSync('src/features/minesweeper/upstream/LICENSE','utf8'))
  await page.keyboard.press('Escape')
  await expect(grid).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(launch).toBeFocused()
  await expect(filter).toHaveValue('测试筛选')
})

test('P17 键盘通关、成绩刷新和跨标签更新',async({page,context,baseURL})=>{
  const launch=page.getByRole('button',{name:'扫雷',exact:true})
  await page.evaluate(()=>{Math.random=()=>0})
  await launch.click()
  await expect(page.getByRole('grid')).toBeFocused()
  await page.keyboard.press('f')
  await expect(page.getByLabel('剩余雷数 9',{exact:true})).toBeVisible()
  await page.getByText('中级',{exact:true}).click()
  await expect(page.getByText('确认换局')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('#ms-0')).toHaveAccessibleName(/红旗/)
  await page.keyboard.press('f')
  await expect(page.locator('#ms-0')).toHaveAccessibleName(/问号/)
  await page.keyboard.press('F2')
  await expect(page.locator('#ms-0')).toHaveAccessibleName(/未翻开/)
  // 仅测试环境控制随机源。首翻最末格，雷位为前十格。
  for(const key of ['ArrowRight','ArrowDown']) for(let i=0;i<8;i++) await page.keyboard.press(key)
  await page.keyboard.press('Enter')
  await expect(page.getByText('排雷成功！')).toBeVisible()
  await expect(page.locator('.ms-foot')).toContainText('本机最佳 1 秒')
  await page.reload()
  await launch.click()
  await expect(page.locator('.ms-foot')).toContainText('本机最佳 1 秒')
  await expect(page.getByLabel('用时秒数 0')).toBeVisible()
  const peer=await context.newPage()
  await peer.goto(baseURL!)
  await peer.evaluate(()=>localStorage.setItem('minesweeper:/self-website/:v1:guest:Beginner','32'))
  await expect(page.locator('.ms-foot')).toContainText('本机最佳 32 秒')
  await peer.close()
  await page.getByText('中级',{exact:true}).click()
  await expect(page.getByRole('gridcell')).toHaveCount(256)
  await expect(page.locator('.ms-foot')).toContainText('本机最佳 —')
})

test('P17 鼠标取消、双击、组合键与中键快开',async({page})=>{
  await page.evaluate(()=>{Math.random=()=>0})
  await page.getByRole('button',{name:'扫雷',exact:true}).click()
  const first=page.locator('#ms-0')
  await first.hover()
  await page.mouse.down()
  await page.mouse.move(10,10)
  await page.mouse.up()
  await expect(first).toHaveAccessibleName(/未翻开/)
  for(const method of ['double','both','middle']) {
    await first.click()
    await expect(first).toHaveAccessibleName(/数字 3/)
    for(const i of [1,9,10]) await page.locator('#ms-'+i).click({button:'right'})
    const cell=page.locator('#ms-11')
    // 数字下方错插一旗，数目正确时应触雷。
    await cell.click()
    await page.locator('#ms-10').click({button:'right'})
    await page.locator('#ms-19').click({button:'right'})
    // 此格相邻四雷 1、2、3、10，补足旗数。
    await page.locator('#ms-2').click({button:'right'})
    await page.locator('#ms-20').click({button:'right'})
    if(method==='double') await cell.dblclick()
    if(method==='middle') await cell.click({button:'middle'})
    if(method==='both') {
      await cell.hover()
      await page.mouse.down()
      await page.mouse.down({button:'right'})
      await page.mouse.up({button:'right'})
      await page.mouse.up()
    }
    await expect(page.getByText('踩到雷了')).toBeVisible()
    await expect(page.locator('#ms-19')).toHaveAccessibleName(/误标/)
    await page.getByLabel('笑脸重开').click()
  }
})

test('P17 触屏长按、最大自定义与窄屏滚动',async({browser,baseURL})=>{
  const page=await browser.newPage({hasTouch:true,viewport:{width:360,height:740}})
  try {
    await page.goto(baseURL!)
    const menu=page.getByLabel('打开侧栏')
    await menu.tap()
    await page.getByRole('button',{name:'扫雷',exact:true}).tap()
    const first=page.locator('#ms-0')
    const box=(await first.boundingBox())!
    const session=await page.context().newCDPSession(page)
    const start={x:box.x+15,y:box.y+15}
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]})
    await page.waitForTimeout(410)
    await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await expect(first).toHaveAccessibleName(/红旗/)
    await expect(page.getByLabel('用时秒数 0')).toBeVisible()
    await page.getByText('自定义',{exact:true}).tap()
    const field=(name:string)=>page.getByRole('textbox',{name,exact:true})
    for(const value of ['','0','2.5','81']){
      await field('雷数').fill(value)
      await page.getByText('开始',{exact:true}).tap()
      await expect(page.getByRole('alert')).toContainText('雷数')
    }
    await field('宽').fill('30')
    await field('高').fill('24')
    await field('雷数').fill('719')
    await page.getByText('开始',{exact:true}).tap()
    await page.getByText('确认换局').tap()
    await expect(page.getByRole('gridcell')).toHaveCount(720)
    const scroller=page.locator('.ms-scroll')
    for(const size of [[375,812],[740,360],[360,740]]) {
      await page.setViewportSize({width:size[0],height:size[1]})
      await expect(page.getByLabel('关闭扫雷')).toBeInViewport()
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
      for(const id of [0,29,690,719]) {
        const corner=page.locator('#ms-'+id)
        await corner.scrollIntoViewIfNeeded()
        await expect(corner).toBeInViewport()
      }
    }
    await scroller.evaluate(el=>el.scrollTo(0,0))
    const rect=(await scroller.boundingBox())!
    for(let i=0;i<6;i++) await session.send('Input.dispatchTouchEvent',{
      type:i?'touchMove':'touchStart',touchPoints:[{x:rect.x+235-i*30,y:rect.y+195-i*20}]})
    await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await expect.poll(()=>scroller.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0)
    await expect(page.getByLabel('剩余雷数 719')).toBeVisible()
    await page.locator('#ms-719').tap()
    await expect(page.getByText('排雷成功！')).toBeVisible()
    await page.getByLabel('关闭扫雷').tap()
    await expect(menu).toBeFocused()
  } finally {await page.close()}
})
test('P17 迟到的加载不重开，隐藏与关闭重叠时不续表',async({page})=>{
  await page.clock.install()
  const launch=page.getByRole('button',{name:'扫雷',exact:true})
  const bundle=/Minesweeper-.*\.js$/
  let resolve!:()=>void
  const hold=new Promise<void>(done=>{resolve=done})
  await page.route(bundle,async r=>{await hold;await r.continue()})
  const pending=page.waitForRequest(bundle)
  await launch.click()
  await pending
  await page.keyboard.press('Escape')
  await expect(launch).toBeFocused()
  const loaded=page.waitForResponse(bundle)
  resolve()
  await loaded
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await launch.click()
  await page.locator('#ms-0').click()
  const hidden=(value:boolean)=>page.evaluate(h=>{
    Object.defineProperty(document,'hidden',{value:h,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
  },value)
  await hidden(true)
  await page.clock.fastForward(5000)
  await page.keyboard.press('Escape')
  await hidden(false)
  await page.clock.fastForward(5000)
  await launch.click()
  await expect(page.getByLabel('用时秒数 1',{exact:true})).toBeVisible()
  await page.clock.fastForward(2000)
  await expect(page.getByLabel('用时秒数 3',{exact:true})).toBeVisible()
  await page.getByText('重新开始',{exact:true}).click()
  await expect(page.getByLabel('用时秒数 0')).toBeVisible()
})

test('P17 存储拒写时保留内存最佳成绩，游戏不提交网络写入',async({page})=>{
  const writes:string[]=[]
  page.on('request',req=>{if(req.method()!=='GET') writes.push(req.method())})
  await page.evaluate(()=>{
    Math.random=()=>0
    Storage.prototype.setItem=()=>{throw new DOMException('模拟拒绝','QuotaExceededError')}
  })
  await page.getByRole('button',{name:'扫雷',exact:true}).click()
  await page.locator('#ms-80').click()
  await expect(page.locator('.ms-warning')).toContainText('未保存')
  await page.getByLabel('笑脸重开').click()
  await expect(page.locator('.ms-foot')).toContainText('本机最佳 1 秒')
  await page.locator('#ms-0').click()
  await page.locator('#ms-1').click()
  await expect(page.getByText('踩到雷了')).toBeVisible()
  await expect(page.locator('.ms-foot')).toContainText('本机最佳 1 秒')
  expect(writes).toEqual([])
})
test('P17 中高级适配窗口，笑脸直接按原难度重开',async({page})=>{
  await page.getByRole('button',{name:'扫雷',exact:true}).click()
  for(const [name,count] of [['中级',256],['高级',480]] as const) {
    const level=page.getByRole('button',{name,exact:true})
    await level.click()
    await expect(page.getByRole('gridcell')).toHaveCount(count)
    for(const [width,height] of [[1920,1080],[1366,768],[1280,720],[1024,600],[740,360],[375,812],[360,640]]) {
      await page.setViewportSize({width,height})
      const box=page.locator('.ms-scroll')
      expect(await box.evaluate(e=>e.scrollHeight-e.clientHeight)).toBe(0)
      expect(await page.locator('.ms-window').evaluate(e=>e.scrollHeight-e.clientHeight)).toBe(0)
      if(width>=1024) expect(await box.evaluate(e=>e.scrollWidth-e.clientWidth)).toBe(0)
      await expect(page.getByText('重新开始',{exact:true})).toBeInViewport({ratio:1})
    }
    await page.locator('#ms-0').click()
    await page.locator('#ms-1').click({button:'right'})
    await page.getByLabel('笑脸重开').click()
    await expect(level).toHaveAttribute('aria-pressed','true')
    await expect(page.getByLabel('用时秒数 0')).toBeVisible()
    await expect(page.getByRole('gridcell',{name:/未翻开/})).toHaveCount(count)
  }
})
