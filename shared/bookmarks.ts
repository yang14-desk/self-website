import { z } from 'zod'

const text = z.string().min(1, '必填').refine(s => s === s.trim(), '首尾不能含空白')
const order = z.int().positive('排序须为正整数')
const address = text.superRefine((s, ctx) => {
  const url = URL.parse(s)
  const error = (message: string) => ctx.addIssue({ code: 'custom', message })
  if (!url || !/^https?:\/\/[^/?#]/i.test(s) || /[\s\\\p{Cc}]/u.test(s)) {
    error('请输入有效的 HTTP(S) 网址')
    return
  }
  if (url.username || url.password || /^https?:\/\/[^/?#]*@/i.test(s)) {
    error('网址不能包含账号或密码')
  }
  const sensitive = /(?:^|[-_])(token|key|secret|password|passwd|pwd|signature|sig|credential|auth|session|jwt|apikey)(?:$|[-_])/i
  for (const params of [url.searchParams, new URLSearchParams(url.hash.slice(1).split('?').pop())]) {
    if ([...params.keys()].some(key => sensitive.test(key))) error('请移除访问凭据参数')
  }
})

const category = z.strictObject({ id: text, name: text, order })
const bookmark = z.strictObject({
  id: text, categoryId: text, title: text, url: address, favorite: z.boolean(), order,
})
export const catalogSchema = z.strictObject({
  schemaVersion: z.literal(1),
  categories: z.array(category),
  bookmarks: z.array(bookmark),
}).superRefine((data, ctx) => {
  const ids = new Set<string>()
  const categories = new Set(data.categories.map(c => c.id))
  const urls = new Map<string, string>()
  for (const group of ['categories', 'bookmarks'] as const) {
    const orders = new Set<number>()
    data[group].forEach((item, i) => {
      const error = (field: string, message: string) =>
        ctx.addIssue({ code: 'custom', path: [group, i, field], message })
      if (ids.has(item.id)) error('id', 'ID 重复')
      if (orders.has(item.order)) error('order', '排序值重复')
      ids.add(item.id)
      orders.add(item.order)
      if ('url' in item) {
        if (!categories.has(item.categoryId)) error('categoryId', '分类不存在')
        const key = URL.parse(item.url)?.href
        if (!key) return
        if (urls.has(key)) error('url', '网址重复，已有条目 ' + urls.get(key))
        else urls.set(key, item.id)
      }
    })
  }
})

export type Catalog = z.infer<typeof catalogSchema>
export type Bookmark = Catalog['bookmarks'][number]
export function parseCatalog(input: unknown): Catalog {
  const result = catalogSchema.safeParse(input)
  if (!result.success) {
    throw new Error(result.error.issues.map(i => i.path.join('.') + ' ' + i.message).join('\n'))
  }
  const data = result.data
  data.categories.sort((a, b) => a.order - b.order)
  data.bookmarks.sort((a, b) => a.order - b.order)
  return data
}
