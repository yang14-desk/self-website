import { expect, it } from 'vitest'
import { parseCatalog } from '../shared/bookmarks.ts'

const category = { id: 'bio', name: '示例', order: 1 }
const book = { id: 'one', title: '甲', categoryId: 'bio', url: 'https://example.org', order: 1, favorite: false }
const data = { schemaVersion: 1, categories: [category], bookmarks: [book] }
const next = { ...book, id: 'two', order: 2, url: 'http://example.org/?x=2#here' }

it('按序读取，保留查询与片段', () => {
  expect(parseCatalog({ ...data, bookmarks: [next, book] }).bookmarks).toEqual([book, next])
})
it.each([
  { schemaVersion: 2 }, { draft: 1 }, { categories: [{ ...category, tags: [] }] },
  { categories: [{ ...category, name: '' }] }, { categories: [category, { ...category, order: 2 }] },
  { bookmarks: [book, { ...next, order: 1 }] }, { bookmarks: [book, { ...next, id: book.id }] },
])('拒绝错误结构或重复 ID、排序 %#', change => {
  expect(() => parseCatalog({ ...data, ...change })).toThrow()
})
it.each([
  { id: '' }, { title: ' ' }, { order: 1.2 }, { order: -1 }, { favorite: undefined },
  { description: '测试' }, { categoryId: 'wrong' }, { url: 'file:///foo' },
  { url: 'https:bad' }, { url: 'http://a b/' }, { url: 'https://user:pw@example.org/' },
  { url: 'https://example.org/?access_token=sample' }, { url: 'https://example.org/#key=dummy' },
])('拒绝非法条目 %#', change => {
  expect(() => parseCatalog({ ...data, bookmarks: [{ ...book, ...change }] })).toThrow(/bookmarks.0/)
})
it('规范化后重复，指出原条目', () => {
  expect(() => parseCatalog({ ...data, bookmarks: [book, { ...next, url: 'https://EXAMPLE.org:443/' }] })).toThrow(/已有条目 one/)
})
