import { useState } from 'react'
import { BookOpen, Dna, Github, Hexagon, Network, Orbit, Share2, Waypoints } from 'lucide-react'

// 常用站点用本地图形，加载页面时不向第三方发送浏览记录。
function mark(host: string) {
  switch (host.replace(/^www\./, '')) {
    case 'scholar.google.com': return <svg viewBox="0 0 40 40">
      <path fill="#4285f4" d="M0 16 20 1l20 15-20 15z"/>
      <path fill="#2557ae" d="M0 16h40L20 31z"/>
      <circle cx="20" cy="26" r="12" fill="#a4c7ff"/>
      <path fill="#74a6fa" d="M8 26a12 12 0 0 0 24 0z"/>
    </svg>
    case 'google.com': return <b style={{color:'#4285f4'}}>G</b>
    case 'ncbi.nlm.nih.gov': return <Dna color="#2e67a1" strokeWidth={2.2} />
    case 'pubmed.ncbi.nlm.nih.gov': return <span className="med"><BookOpen strokeWidth={2.6}/></span>
    case 'webofscience.com': return <svg viewBox="0 0 40 40" fill="none" strokeWidth="7">
      <path d="M21 5Q8 12 6 28" stroke="#6421c9"/><path d="M5 27Q21 34 33 27" stroke="#1bb991"/>
      <path d="M34 29Q32 13 19 5" stroke="#2b2444"/></svg>
    case 'uniprot.org': return <Waypoints color="#038777" strokeWidth={2.4}/>
    case 'nature.com': return <b className="nature">n</b>
    case 'deepl.com': return <span className="deep"><Share2 fill="white"/></span>
    case 'github.com': return <span className="git"><Github fill="white"/></span>
    case 'ensembl.org': return <Orbit color="#a74574"/>
    case 'genome.jp': return <Network color="#4079bc"/>
    case 'rcsb.org': return <Hexagon color="#419cb6"/>
    case 'science.org': return <b style={{color:'#be2036',fontFamily:'Georgia'}}>S</b>
    case 'arxiv.org': return <b style={{color:'#ae2323'}}>χ</b>
  }
}

export function SiteIcon({ host, title, logo }: { host: string, title: string, logo?: string }) {
  const [failed, setFailed] = useState(false)
  const image = logo ?? (host === 'www.ebi.ac.uk' ? new URL('./helix.svg', import.meta.url).href : undefined)
  const colors = ['#4379ab', '#5c62a1', '#238477', '#bd6637', '#7651a6']
  const color = colors[title.charCodeAt(0) % colors.length]
  return <span className="site-icon" aria-hidden="true">
    {image && !failed
      ? <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      : (!image && mark(host)) || <span className="initial" style={{ color, background: color + '15' }}>
          {Array.from(title)[0].toUpperCase()}
        </span>}
  </span>
}
