import { useState } from 'react'
import { ArrowUpRight, Search, SearchX, X } from 'lucide-react'
import type { Bookmark, Catalog } from '../../../shared/bookmarks.ts'
import { favorites, selectBookmarks } from './filter'
import { bookmarkLogo } from './bookmarkLogo'
import { SiteIcon } from './SiteIcon'

function Link({ item, compact = false }: { item: Bookmark, compact?: boolean }) {
  const url = new URL(item.url)
  const host = url.hostname
  const logo = bookmarkLogo(url)
  return <a href={item.url} rel="noopener noreferrer" target="_blank" title={item.title}
            className={compact ? 'quick' : 'bookmark'}>
    <SiteIcon key={logo ?? host} logo={logo} host={host} title={item.title}/>
    <div className="min-w-0">
      <div className="truncate">{item.title}</div>
      {!compact && <div className="domain truncate">{host.replace(/^www\./, '')}</div>}
    </div>
    {!compact && <ArrowUpRight className="shrink-0 ml-auto" size={17} aria-hidden/>}
  </a>
}

export function Collection({ data, route, home = false, owner = false }: {
  data: Catalog, route: string, home?: boolean, owner?: boolean
}) {
  const [term, filter] = useState('')
  const [group, choose] = useState('')
  const category = data.categories.find(c => owner ? c.id === group : route === '#/category/' + encodeURIComponent(c.id))
  const pinned = favorites(data.bookmarks)
  const onlyPinned = route === '#/favorites'
  const visible = selectBookmarks(data.bookmarks, category?.id, term)
  return <>
    {(!category || owner) && (pinned.length > 0 || onlyPinned) && <section aria-label="常用网站">
      <h2>常用网站</h2>
      {pinned.length ? <div className="quick-grid">
        {pinned.map(item => <Link item={item} key={item.id} compact/>)}
      </div> : <p className="mt-4 text-slate-500">暂未设置常用网站</p>}
    </section>}
    {!onlyPinned && <section aria-label="收藏列表">
      <div className="collection-head">
        <h2>{owner ? '收藏夹' : category?.name ?? '全部收藏'}<span aria-live="polite">{visible.length}</span></h2>
        {owner && <select aria-label="收藏分类" value={group} onChange={e=>choose(e.target.value)}>
          <option value="">全部分类</option>
          {data.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
        </select>}
        <div className="filter flex items-center gap-2">
          <Search size={17} aria-hidden/>
          <input placeholder="筛选名称或域名" aria-label="筛选收藏" value={term}
            autoComplete="off" spellCheck={false} onChange={e => filter(e.target.value)}/>
          {term && <button onClick={() => filter('')} aria-label="清空筛选"><X size={16}/></button>}
        </div>
      </div>
      <div className="cards">
        {(home ? visible.slice(0,24) : visible).map(item => <Link item={item} key={item.id}/>)}
      </div>
      {!visible.length && <div role="status" className="empty">
        <SearchX size={28}/>{term ? '没有匹配的收藏' : '暂无收藏'}
        {term && <button onClick={() => filter('')}>清空筛选</button>}
      </div>}
    </section>}
  </>
}
