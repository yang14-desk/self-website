import { parse, type DefaultTreeAdapterMap } from 'parse5'
import JSON5 from 'json5'
import { z } from 'zod'
import { parseCatalog } from '../shared/bookmarks.ts'

const rows = z.array(z.object({
  id: z.int().positive(), name: z.string(), category: z.string(), url: z.string(),
})).min(1)

export function extractLegacy(html: string) {
  const categories: { id: string, name: string, order: number }[] = []
  const scripts: string[] = []
  function visit(node: DefaultTreeAdapterMap['node']) {
    if ('tagName' in node && ['button', 'script'].includes(node.tagName)) {
      const content = node.childNodes.map(n => 'value' in n ? n.value : '').join('').trim()
      const id = node.attrs.find(a => a.name === 'data-category')?.value
      if (node.tagName === 'button' && id && id !== 'all') {
        categories.push({ id, name: content, order: categories.length + 1 })
      }
      if (node.tagName === 'script') {
        const match = content.match(/\bconst\s+tools\s*=\s*(\[[\s\S]*?\])\s*;/)
        if (match) scripts.push(match[1])
      }
    }
    if ('childNodes' in node) node.childNodes.forEach(visit)
  }
  visit(parse(html))
  if (scripts.length !== 1 || !categories.length) throw Error('请核对旧页的分类和 tools 数组')
  // 只解析数据字面量，绝不执行旧页脚本。
  const original = rows.parse(JSON5.parse(scripts[0]))
  const data = parseCatalog({
    schemaVersion: 1, categories,
    bookmarks: original.map((row, index) => ({
      id: 'legacy-' + row.id, categoryId: row.category, title: row.name,
      url: row.url, favorite: false, order: index + 1,
    })),
  })
  const mapping = data.bookmarks.map((b, i) => {
    const u = new URL(b.url)
    const flags = [u.protocol === 'http:' && 'HTTP 待复核', u.search && '保留查询', u.hash && '保留片段'].filter(Boolean)
    return { oldId: original[i].id, ...b, flags }
  })
  const report = {
    counts: categories.map(c => ({ ...c, count: mapping.filter(b => b.categoryId === c.id).length })),
    total: mapping.length, http: mapping.filter(b => b.url.startsWith('http:')).map(b => b.oldId),
    exceptions: mapping.filter(b => b.flags.length).map(({ oldId, flags }) => ({ oldId, flags })),
    mapping,
  }
  return { data, report }
}
