import { test,expect } from '@playwright/test'

for (const [width,height] of [[1366,768],[1920,1080]]) {
  test('T13 预检，双栏首屏和键盘 '+width,async ({page,context,baseURL})=>{
    await page.setViewportSize({width,height})
    await context.route('**/*',r=>r.request().url().startsWith(baseURL!)?r.continue():r.fulfill({body:'目标'}))
    await page.goto('./')
    await expect(page.locator('.desk .quick')).toHaveCount(8)
    await expect(page.locator('.bookmark')).toHaveCount(6)
    const left = (await page.locator('.resources').boundingBox())!
    const right = (await page.locator('.research').boundingBox())!
    expect(left.width).toBeCloseTo(right.width,0)
    expect(left.x).toBeGreaterThan(208)
    expect(right.x-left.x-left.width).toBe(20)
    await expect(page.locator('.deadline')).toHaveCount(3)
    for (const selector of ['.quick:last-child','.deadline','.task','.add input','.hero button']) {
      await expect(page.locator(selector).first()).toBeInViewport({ratio:1})
    }
    await page.screenshot({path:'test-results/desk-'+width+'.png'})
    const search=page.getByLabel('文献关键词')
    await search.focus()
    await page.keyboard.type('A+B & C')
    const popup=page.waitForEvent('popup')
    await page.keyboard.press('Enter')
    const opened=await popup
    await expect(opened).toHaveURL('https://scholar.google.com/scholar?q=A%2BB+%26+C')
    await opened.close()
    await search.focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(page.locator('.quick').first()).toBeFocused()
    const link=page.waitForEvent('popup')
    await page.keyboard.press('Enter')
    await (await link).close()
    await page.getByLabel('收藏分类').selectOption('database')
    await expect(page.locator('.bookmark').first()).toBeVisible()
    const input=page.getByLabel('今日任务标题')
    await input.fill('A'.repeat(350))
    await input.press('Enter')
    await page.keyboard.press('Tab')
    await expect(page.getByText('全部任务')).toBeFocused()
    await page.keyboard.press('Tab')
    const first=page.getByRole('checkbox').first()
    await expect(first).toBeFocused()
    await expect(first).toHaveCSS('outline-style','solid')
    await page.keyboard.press('Space')
    await expect(page.getByRole('status')).toContainText('2 / 7')
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
    await page.getByText('全部任务').click()
    await expect(page.locator('.task')).toHaveCount(5)
    await page.getByText('已完成',{exact:true}).click()
    await expect(page.locator('.task')).toHaveCount(2)
    await page.goBack()
    await expect(page.locator('.task')).toHaveCount(5)
  })
}

test('先折叠侧栏，再切单栏，路由刷新和退出',async ({page})=>{
  await page.goto('./')
  for (const width of [1151,1050,941,940,768,390,320]) {
    await page.setViewportSize({width,height:844})
    await expect(page.locator('.desk .quick')).toHaveCount(8)
    expect(await page.locator('aside').isVisible()).toBe(width>1150)
    expect((await page.locator('.desk').evaluate(el=>getComputedStyle(el).gridTemplateColumns)).split(' ')).toHaveLength(width>940?2:1)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
    if (width===390) await page.screenshot({path:'test-results/desk-390.png',fullPage:true})
  }
  for (const name of ['收藏夹','任务','便签','专注','账号','首页']) {
    await page.getByLabel('打开侧栏').click()
    await page.getByRole('navigation').getByText(name,{exact:true}).click()
    await expect(page.locator('aside')).toBeHidden()
    await expect(page.locator('nav [aria-current]')).toHaveText(name)
  }
  await page.getByText('查看全部',{exact:true}).click()
  await page.reload()
  await expect(page.locator('.deadline')).toHaveCount(4)
  await page.getByLabel('打开侧栏').click()
  await page.getByText('退出').click()
  await expect(page.locator('.workspace')).toHaveCount(0)
})
