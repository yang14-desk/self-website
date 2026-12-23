import { expect, it } from 'vitest'
import { extractLegacy } from '../scripts/legacy.ts'

const html = `<button data-category="all">全部</button><button data-category="x">工具</button>
<script>const tools = [{ id: 7, name: '示例', category: 'x', description: '仅本地',
tags: ['只读'], url: 'http://example.org/a?q=1#p', }]; throw Error()</script>`
it('只提取白名单，在原始顺序上生成稳定 ID', () => {
  const result = extractLegacy(html)
  expect(result.data.categories).toEqual([{ id: 'x', name: '工具', order: 1 }])
  expect(result.data.bookmarks).toEqual([{ id: 'legacy-7', title: '示例', order: 1,
    favorite: false, categoryId: 'x', url: 'http://example.org/a?q=1#p' }])
  expect(result.report.http).toEqual([7])
  expect(result).toEqual(extractLegacy(html))
})
it('拒绝可执行表达式', () => {
  expect(() => extractLegacy(html.replace('id: 7', 'id: getId()'))).toThrow()
})
