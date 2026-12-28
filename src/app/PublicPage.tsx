import { MineEntry } from '../features/minesweeper/MineEntry'
import { useEffect, useRef, useState } from 'react'
import { Atom, BookOpen, BookOpenText, Boxes, Database, Dna, FlaskConical, Folder, Layers3,
  LayoutGrid, LogIn, Menu, Star, Wrench, X, type LucideIcon } from 'lucide-react'
import { useCatalog } from './useCatalog'
import { Search } from '../features/search/Search'
import { Collection } from '../features/bookmarks/Collection'
import { Molarity } from '../features/molarity/Molarity'

const icons = new Map<string, LucideIcon>([
  ['database', Database], ['resource', BookOpenText], ['sequence', Dna], ['protein', Atom],
  ['multi-omics', Layers3], ['material', FlaskConical], ['tool', Wrench],
])

export function PublicPage({signIn, message}: {signIn?:()=>void, message?:string}) {
  const {data, failed, load} = useCatalog()
  const [route, navigate] = useState(location.hash)
  const [mobile, toggle] = useState(false)
  const menu = useRef<HTMLButtonElement>(null)
  const [login, setLogin] = useState(false)
  useEffect(() => {
    function change() {
      navigate(location.hash)
      toggle(false)
      window.scrollTo(0, 0)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') { toggle(false); setLogin(false) }
    }
    window.addEventListener('hashchange', change)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('hashchange', change)
      window.removeEventListener('keydown', escape)
    }
  }, [])
  const links = data?.categories.map(c => ({
    href: '#/category/' + encodeURIComponent(c.id), name: c.name, Icon: icons.get(c.id) ?? Folder,
    count: data.bookmarks.filter(b => b.categoryId === c.id).length,
  })) ?? []
  const active = links.some(l => l.href === route) || route === '#/favorites' ? route : '#/'
  const brand = <a href="#/" className="brand" onClick={() => toggle(false)}>
    <span><BookOpen size={22}/></span>楊的工作台
  </a>
  return <>
    <header>{brand}<button ref={menu} aria-expanded={mobile} aria-label="打开侧栏" onClick={() => toggle(true)}><Menu/></button></header>
    {mobile && <button aria-label="关闭导航" className="shade" onClick={() => toggle(false)}/>}
    <aside className={mobile ? 'open' : ''}>
      <div className="flex items-center justify-between">{brand}
        <button className="close" aria-label="收起侧栏" onClick={() => toggle(false)}><X/></button>
      </div>
      <nav aria-label="收藏导航" onClick={event => {
        const target = event.target as Element
        if (target.closest('button[aria-haspopup="dialog"]')) toggle(false)
        const link = target.closest('a')
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        navigate(link.hash)
        toggle(false)
      }}>
        <a href="#/favorites" aria-current={active === '#/favorites' ? 'page' : undefined}><Star/>常用网站</a>
        <a href="#/" aria-current={active === '#/' ? 'page' : undefined}><LayoutGrid/>全部收藏<span>{data?.bookmarks.length}</span></a>
        <Molarity key={route} menu={menu}/>
        <MineEntry role="guest" route={route} menu={menu}/>
        <h3>收藏分类</h3>
        {links.map(({ href, name, Icon, count }) =>
          <a key={href} href={href} aria-current={active === href ? 'page' : undefined}>
            <Icon/>{name}<span>{count}</span>
          </a>)}
      </nav>
      <footer>
        {login && <p role="status">站主登录暂未开放，仍可浏览公开资源。</p>}
        {message && mobile && <p role="status">{message}</p>}
        <button onClick={signIn ?? (() => setLogin(!login))} aria-expanded={signIn ? undefined : login}><LogIn/>站主登录</button>
      </footer>
    </aside>
    <main>
      {message && !mobile && <p role="status" className="login-notice">{message}</p>}
      <Search/>
      {data ? <Collection key={active} data={data} route={active}/> :
        failed ? <div className="empty" role="alert"><Boxes/>收藏加载失败<button onClick={load}>重新加载</button></div>
        : <p role="status">正在加载收藏…</p>}
    </main>
  </>
}
