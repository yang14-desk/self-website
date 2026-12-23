import { createRoot } from 'react-dom/client'
import './style.css'
import { PublicPage } from './app/PublicPage'

declare const __AUTH_CONFIG__: { url:string, key:string } | null

const query = new URLSearchParams(location.search)
const failed = query.has('error') || query.has('error_description') || /(?:access_token|refresh_token|error)=/.test(location.hash)
const code = query.get('code')
if (query.has('code') || failed) history.replaceState(null,'',import.meta.env.BASE_URL)

const root = createRoot(document.getElementById('root')!)
root.render(<PublicPage message={failed ? '登录未完成，请重试。':undefined}/>)
if (import.meta.env.DEV && import.meta.env.MODE === 'owner') {
  import('./app/ownerDemo').then(({default: Demo})=>{
    root.render(<Demo exit={()=>root.render(<PublicPage/>)}/>)
  })
} else if (__AUTH_CONFIG__) {
  const config = __AUTH_CONFIG__
  const storageKey = 'workbench:' + config.url + import.meta.env.BASE_URL
  function connect(login = false) {
    import('./app/session').then(({start})=>start(root,config,storageKey,{code,failed,login}))
      .catch(()=>root.render(<PublicPage message="登录服务暂不可用，仍可浏览公开资源。" signIn={()=>location.reload()}/>))
  }
  try {
    if (code || failed || localStorage.getItem(storageKey)) connect()
    else root.render(<PublicPage signIn={()=>connect(true)}/>)
  } catch {
    root.render(<PublicPage message="请允许本站使用浏览器存储后再登录。"/>)
  }
}
