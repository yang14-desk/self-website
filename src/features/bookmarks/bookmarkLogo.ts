import chatgpt from './logos/logo-chatgpt.png?no-inline'
import deepseek from './logos/logo-deepseek.png?no-inline'
import ncbi from './logos/logo-ncbi.png?no-inline'
import rapdb from './logos/logo-rapdb.png?no-inline'
import ricedata from './logos/logo-ricedata.png?no-inline'
import seedseek from './logos/logo-seedseek.png?no-inline'
import tair from './logos/logo-tair.svg?no-inline'
import wos from './logos/logo-wos.png?no-inline'

// 只通过明确的主机名与产品路径选择本地文件。TAIR 使用独立绘制的植物图形。
export function bookmarkLogo({ hostname, pathname }: URL) {
  switch (hostname) {
    case 'chat.deepseek.com': return deepseek
    case 'chatgpt.com':
    case 'www.chatgpt.com': return chatgpt
    case 'webofscience.clarivate.cn':
    case 'www.webofscience.com':
    case 'webofscience.com': return wos
    case 'www.ricedata.cn':
    case 'ricedata.cn': return ricedata
    case 'ncbi.nlm.nih.gov':
    case 'www.ncbi.nlm.nih.gov': return pathname === '/' ? ncbi : undefined
    case 'www.arabidopsis.org':
    case 'arabidopsis.org': return tair
    case 'rapdb.dna.naro.go.jp': return rapdb
    case 'www.seedseek.cn':
    case 'seedseek.cn': return seedseek
  }
}
