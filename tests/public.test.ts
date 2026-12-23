import { expect, it } from 'vitest'
import { providers, searchUrl } from '../src/features/search/providers'
import { selectBookmarks, favorites } from '../src/features/bookmarks/filter'

const items = Array.from({length:12}, (_, i) => ({
  id: String(i), order: i+1, categoryId: i%2 ? 'a' : 'b', title: '测试' + i,
  url: 'https://example.org/path' + i, favorite: i > 0,
}))
it('取前八个常用', () => expect(favorites(items)).toEqual(items.slice(1,9)))
it('仅按标题与域名过滤并限制分类', () => {
  expect(selectBookmarks(items, 'a', ' EXAMPLE.ORG ')).toHaveLength(6)
  expect(selectBookmarks(items, undefined, 'path')).toHaveLength(0)
  expect(selectBookmarks(items, undefined, '测试10')).toEqual([items[10]])
})
it.each(providers)('$name 空值拦截与编码', provider => {
  expect(searchUrl(provider, '   ')).toBeNull()
  const term = '材料 A+B & 表征'
  const url = new URL(searchUrl(provider, term)!)
  expect(url.searchParams.get(provider.param)).toEqual(term)
  expect(url.origin).toBe(new URL(provider.url).origin)
})
