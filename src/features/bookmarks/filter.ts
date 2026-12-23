import type { Bookmark } from '../../../shared/bookmarks.ts'

export function selectBookmarks(items: Bookmark[], category: string | undefined, query: string) {
  const term = query.trim().toLowerCase()
  return items.filter(item => (!category || item.categoryId === category) &&
    (!term || item.title.toLowerCase().includes(term) || new URL(item.url).hostname.includes(term)))
}

export const favorites = (items: Bookmark[]) => items.filter(b => b.favorite).slice(0, 8)
