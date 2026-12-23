import { useState } from 'react'
import { ChevronDown, Search as Magnifier } from 'lucide-react'
import { providers, searchUrl } from './providers'
import { SiteIcon } from '../bookmarks/SiteIcon'

export function Search({initial}: {initial?:string}) {
  const [provider, select] = useState(providers.find(p=>p.name===initial) ?? providers[0])
  const [invalid, setInvalid] = useState(false)
  return <section className="hero" aria-labelledby="search-title">
    <h1 id="search-title">学术搜索</h1>
    <form autoComplete="off" onSubmit={event => {
      event.preventDefault()
      const input = event.currentTarget.querySelector('input')!
      const url = searchUrl(provider, input.value)
      if (!url) {
        setInvalid(true)
        input.focus()
        return
      }
      window.open(url, '_blank', 'noopener,noreferrer')
    }}>
      <div className="provider flex items-center gap-2">
        <SiteIcon title={provider.name} host={new URL(provider.url).hostname} />
        {provider.name}<ChevronDown size={16} />
        <select value={provider.name} aria-label="学术搜索平台"
          onChange={e => select(providers[e.target.selectedIndex])}>
          {providers.map(p => <option key={p.name}>{p.name}</option>)}
        </select>
      </div>
      <input aria-label="文献关键词" type="text" autoComplete="off" spellCheck={false}
        placeholder="输入关键词、论文标题或 DOI" onChange={() => setInvalid(false)}
        aria-invalid={invalid} />
      <button className="flex items-center justify-center gap-2">
        <Magnifier size={19} />搜索
      </button>
    </form>
    {invalid && <div role="alert">请输入检索关键词</div>}
  </section>
}
