import { clearTimer } from './device'
import { flushSync } from 'react-dom'
import type { Root } from 'react-dom/client'
import { createClient } from '@supabase/supabase-js'
import { PublicPage } from './PublicPage'
import { ownerRoute } from './routes'

type Callback = {code:string|null, failed:boolean, login:boolean}

export async function start(root:Root, config:{url:string,key:string}, storageKey:string, callback:Callback) {
  const base = import.meta.env.BASE_URL
  const returnKey = storageKey+':return'
  const client = createClient(config.url,config.key,{
    auth:{storageKey,flowType:'pkce',detectSessionInUrl:false,persistSession:true},
  })
  let active:AbortController|undefined
  let workspace:AbortController|undefined
  let ownerId:string|undefined
  let dirty = false
  let sessionToken = ''
  let expires:number|undefined
  let exiting = false
  const signedOutKey = storageKey + ':exit'
  function show(message?:string) {
    root.render(<PublicPage signIn={login} message={message}/>)
  }
  function clear(message?:string) {
    window.clearTimeout(expires)
    active?.abort()
    active = undefined
    workspace?.abort()
    workspace = undefined
    ownerId = undefined
    sessionToken = ''
    dirty = false
    flushSync(()=>show(message))
  }
  function forget() {
    localStorage.removeItem(storageKey)
    localStorage.removeItem(storageKey+'-code-verifier')
    sessionStorage.removeItem(returnKey)
  }
  async function logout(message?:string) {
    if (exiting) return
    exiting = true
    void clearTimer(storageKey)
    clear(message)
    history.replaceState(null,'',base)
    localStorage.setItem(signedOutKey,crypto.randomUUID())
    try {
      const {error}=await client.auth.signOut({scope:'local'})
      if (error) throw error
    } catch {
      show('本机已退出，网络异常，未能确认服务端注销。')
    } finally { forget(); exiting=false }
  }
  function canExit() {
    return !dirty || confirm('有尚未保存的修改，放弃修改并退出？')
  }
  async function login() {
    if (exiting) return
    try {
      const response=await fetch(config.url+'/auth/v1/settings',{
        headers:{apikey:config.key},signal:AbortSignal.timeout(8000),cache:'no-store',
      })
      if (!response.ok || !(await response.json()).external?.github) {
        show('GitHub 登录尚未启用，仍可浏览公开资源。')
        return
      }
      sessionStorage.setItem(returnKey,ownerRoute(location.hash))
      const {error}=await client.auth.signInWithOAuth({
        provider:'github',options:{redirectTo:new URL(base, location.origin).href},
      })
      if (error) throw error
    } catch {
      show('登录服务暂不可用，请稍后重试。')
    }
  }
  async function verify() {
    const check = new AbortController()
    active?.abort()
    active = check
    const {signal}=check
    try {
      const {data:{session}}=await client.auth.getSession()
      if (signal.aborted || exiting) return
      if (!session) { void clearTimer(storageKey); clear(); return }
      sessionToken=session.access_token
      window.clearTimeout(expires)
      if (session.expires_at) {
        expires=window.setTimeout(()=>{if (!signal.aborted) void logout('会话已失效，请重新登录。')},
          Math.max(0,session.expires_at*1000-Date.now()))
      }
      const {data,error}=await client.rpc('is_site_owner').abortSignal(signal)
      if (signal.aborted) return
      if (error && ['42501','PGRST301','PGRST303'].includes(error.code)) {
        await logout('会话已失效，请重新登录。')
        return
      }
      if (error) throw error
      if (data!==true) {
        await logout('当前账号未获站主授权，可继续浏览公开资源。')
        return
      }
      // 同一站主自动续期时继续保留尚未保存的表单及正在进行的请求。
      if (workspace && ownerId===session.user.id) return
      const {default:Owner}=await import('../features/account/Owner')
      if (signal.aborted) return
      workspace?.abort()
      workspace=new AbortController()
      const ownerSignal=workspace.signal
      ownerId=session.user.id
      root.render(<Owner key={ownerId} timerKey={storageKey} scope={storageKey+':owner:'+ownerId} client={client} signal={ownerSignal} canExit={canExit} exit={()=>void logout()}
        invalidate={()=>{if(!ownerSignal.aborted) void logout('会话已失效，请重新登录。')}}
        modified={value=>{if(!ownerSignal.aborted) dirty=value}}/>)
    } catch {
      if (!signal.aborted) clear('身份验证失败，请稍后重新登录。')
    }
  }
  window.addEventListener('beforeunload',e=>{
    if (dirty) { e.preventDefault(); e.returnValue=true }
  })
  window.addEventListener('pagehide',()=>clear())
  window.addEventListener('pageshow',e=>{ if (e.persisted) void verify() })
  window.addEventListener('storage',e=>{
    if (e.key===signedOutKey || (e.key===storageKey && !e.newValue) || e.key===null) {
      clear()
      history.replaceState(null,'',base)
    }
  })
  show()
  if (callback.login) { await login(); return }
  if (callback.failed || callback.code) {
    const destination=ownerRoute(sessionStorage.getItem(returnKey)??'')
    sessionStorage.removeItem(returnKey)
    if (callback.failed || !callback.code || !localStorage.getItem(storageKey+'-code-verifier')) {
      show('登录未完成，请重新登录。')
      return
    }
    const {error}=await client.auth.exchangeCodeForSession(callback.code)
    if (error) { show('登录回跳无效，请重新登录。'); return }
    history.replaceState(null,'',base+destination)
  }
  client.auth.onAuthStateChange((event,session)=>{
    if (exiting || event==='INITIAL_SESSION') return
    if (event==='SIGNED_OUT') {
      void clearTimer(storageKey)
      clear()
      history.replaceState(null,'',base)
    } else if (session && session.access_token!==sessionToken && active) {
      if (ownerId && ownerId!==session.user.id) {
        void clearTimer(storageKey)
        clear()
        setTimeout(()=>{ if (!exiting) void verify() },0)
        return
      }
      // 避免在 Auth 回调持锁期间调用另一个 Auth 方法。
      setTimeout(()=>{ if (active && !exiting) void verify() },0)
    }
  })
  await verify()
}
