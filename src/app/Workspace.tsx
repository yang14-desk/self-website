import type { FocusRepo } from '../features/focus/repository'
import { useHistory } from '../features/focus/useHistory'
import { FocusPage } from '../features/focus/FocusPage'
import { MineEntry } from '../features/minesweeper/MineEntry'
import { useDrafts, type Drafts } from '../features/bookmarks/useDrafts'
import type { Publisher } from '../features/bookmarks/publishing'
import { Manager } from '../features/bookmarks/Manager'
import { Modal } from '../features/bookmarks/Editor'
import { Focus, useFocus } from '../features/focus/Focus'
import { Molarity } from '../features/molarity/Molarity'
import type { DurationSettings } from '../features/focus/durations'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { BookMarked, ChevronRight, CircleUserRound, House, ListChecks, LogOut, Menu, StickyNote, Timer, X } from 'lucide-react'
import { Brand } from './Brand'
import { type Repository } from '../features/workflow/repository'
import { DirtyContext } from '../features/workflow/Draft'
import { useWorkflow } from '../features/workflow/useWorkflow'
import type { Session } from '../features/workflow/board'
import type { LeaveGuard } from '../features/workflow/LeavePrompt'
import { Records } from '../features/workflow/Records'
import { Notes,QuickNote } from '../features/workflow/Notes'
import { Search } from '../features/search/Search'
import { Collection } from '../features/bookmarks/Collection'
import { ownerRoute, taskViews } from './routes'
import { useCatalog } from './useCatalog'
import { LocalPet } from './LocalPet'
import { PetSettings, usePetProfile } from './pet/PetSettings'
import { OrbSettings, useOrbRack } from './pet/OrbRack'
import { createdOrb } from './pet/orbs'
import './workspace.css'
import '../features/workflow/notes.css'

const links = [
  ['#/', '首页', House], ['#/bookmarks','收藏夹',BookMarked], ['#/tasks','任务',ListChecks],
  ['#/notes','便签',StickyNote], ['#/focus','专注',Timer],
] as const

type Props = {
  historyRepo:FocusRepo,
  repo:Repository, signal:AbortSignal, modified?:(dirty:boolean)=>void,
  publisher?:Publisher, canExit?:()=>boolean,
  label?:string, exit:()=>void, account?: ReactNode,
  zone?: string, provider?: string, settings?: DurationSettings, retryPreferences?:()=>void, scope:string, timerKey?:string,
}

function Resources({zone,home,provider,model,review,reviewed}:{zone?:string,home:boolean,provider?:string,model:Drafts,review:boolean,reviewed:()=>void}) {
  const {data,failed,load} = useCatalog()
  return <div className="resources">
    <Search key={provider} initial={provider}/>
    {data ? home?<Collection data={model.online??data} route="#/" home owner/>:
      <Manager zone={zone} model={model} data={data} review={review} reviewed={reviewed}/> :
      failed ? <button onClick={load}>收藏加载失败，重新加载</button> : <p>正在加载收藏…</p>}
    {home && <a className="more" href="#/bookmarks">查看全部收藏{model.dirty?" · 有本机草稿":model.draft?.target?" · 部署待核对":""}<ChevronRight/></a>}
  </div>
}

export default function Workspace({historyRepo,repo,signal,modified,label,exit,account,zone,provider,settings,retryPreferences,scope,timerKey,publisher,canExit}:Props) {
  const [route, go] = useState(ownerRoute(location.hash))
  const [open,toggle] = useState(false)
  const menu = useRef<HTMLButtonElement>(null)
  const model=useDrafts(scope,signal,publisher)
  const [leaving,ask]=useState(false)
  const [review,reviewing]=useState(false)
  const rack=useOrbRack(scope,signal)
  const clock=useFocus(timerKey??scope,scope,settings?.current,signal,rack.clock)
  const flow=useWorkflow(repo,zone??'UTC',signal,(row,day)=>rack.add(createdOrb(row,day)))
  const historyModel=useHistory(historyRepo,signal,clock.queue,clock.ack,route,scope,flow.today,zone)
  const pet=usePetProfile(scope)
  // 待跳转目标只在这次登录内传递。离开被取消时也要消费，避免下次误选。
  const requestedNote=useRef<string|undefined>(undefined)
  const [noteEntry,setNoteEntry]=useState<string>()
  function readNote(id?:string) {
    if(signal.aborted) return
    requestedNote.current=id
    location.hash='#/notes'
  }
  const filters=useRef<Session>({})
  const guard=useRef<LeaveGuard>(null)
  const pending=useRef(new Set<symbol>())
  const mark=useCallback((key:symbol,dirty:boolean)=>{
    if (dirty) pending.current.add(key)
    else pending.current.delete(key)
    modified?.(pending.current.size>0)
  },[modified])
  useEffect(()=>{
    if (!model.draft || !model.warning) return
    const key=Symbol()
    mark(key,true)
    return ()=>mark(key,false)
  },[mark,model.warning,!!model.draft])
  useEffect(() => {
    function change() {
      const next=ownerRoute(location.hash)
      const target=requestedNote.current
      requestedNote.current=undefined
      if(next!==route&&guard.current?.(()=>{location.hash=next})) {
        history.replaceState(null,'',route)
        return
      }
      if (next!==route && pending.current.size && !confirm('放弃本页尚未保存的修改并离开？')) {
        history.replaceState(null,'',route)
        return
      }
      if(next!==route) setNoteEntry(next==='#/notes'?target:undefined)
      go(next)
      toggle(false)
      window.scrollTo(0,0)
    }
    function close(e:KeyboardEvent) { if (e.key === 'Escape') toggle(false) }
    window.addEventListener('hashchange',change)
    window.addEventListener('keydown',close)
    return () => {
      window.removeEventListener('hashchange',change)
      window.removeEventListener('keydown',close)
    }
  }, [route])
  async function requestExit() {
    if(guard.current?.(requestExit)) return
    if (canExit ? !canExit() : pending.current.size && !confirm('放弃尚未保存的修改并退出？')) return
    if (pet.dirty && !confirm('桌宠设置尚未保存，放弃修改并退出？')) return
    if(clock.queue.length&&!confirm('专注记录尚未同步，放弃待同步记录并退出？'))return
    if (await model.beforeExit()) exit()
    else ask(true)
  }
  const home = route === '#/'
  const taskPage = Object.hasOwn(taskViews, route)
  const brand = <Brand onClick={() => toggle(false)} />
  const privateView=home || taskPage || route==='#/deadlines' || route==='#/notes'
  return <DirtyContext.Provider value={mark}><div className="workspace">
    <header>{brand}<button ref={menu} aria-expanded={open} aria-label="打开侧栏" onClick={()=>toggle(true)}><Menu/></button></header>
    {open && <button className="shade" aria-label="关闭导航" onClick={()=>toggle(false)}/>}
    <aside className={open?'open':''}>
      <div className="flex items-center justify-between">{brand}
        <button className="close" aria-label="收起侧栏" onClick={()=>toggle(false)}><X/></button>
      </div>
      <nav aria-label="站主导航" onClick={()=>toggle(false)}>
        {links.map(([href,name,Icon])=><a key={href} href={href}
          aria-current={href===route || (href==='#/tasks' && (taskPage || route==='#/deadlines'))?'page':undefined}>
          <Icon/>{name}</a>)}
        <Molarity key={route} menu={menu}/>
        <MineEntry key={scope} reminder={clock.reminder} role="owner" route={route} menu={menu}/>
        <a href="#/account" aria-current={route==='#/account'?'page':undefined}><CircleUserRound/>账号</a>
      </nav>
      {pet.draft.show && <LocalPet profile={pet.draft} completed={flow.completionCount} rack={rack.change}
        phase={clock.round.state==='running'?clock.round.phase:null}/>}
      <footer><p>{label ?? '站主已登录'}</p><button disabled={model.busy} onClick={requestExit}><LogOut/>退出</button></footer>
    </aside>
    <main className={home?'desk':route==='#/notes'?'notes-page':''}>
      {(home || route==='#/bookmarks') && <Resources zone={zone} key={route} home={home} provider={provider} model={model} review={review} reviewed={()=>reviewing(false)}/>}
      {privateView && <div className="research" key={'research:'+route}>
        {flow.status==='failed' && <div className="fetch-error" role="alert">刷新失败，数据可能不是最新。
          <button className="link" onClick={()=>void flow.refresh()}>重新读取</button></div>}
        {!zone?<p>{retryPreferences?<>无法读取偏好。<button className="link" onClick={retryPreferences}>重试</button></>:'正在读取工作时区…'}</p>:
          flow.status==='loading'?<p>正在读取私人记录…</p>:route==='#/notes'&&flow.status==='failed'&&!flow.loaded?null:<>
            {route!=='#/notes' && <Records flow={flow} route={route} filters={filters.current} guard={guard}/>}
            {home?<QuickNote flow={flow} readNote={readNote}/>:route==='#/notes'&&<Notes flow={flow} entry={noteEntry} consumed={()=>setNoteEntry(undefined)}/>}
            {home && <Focus clock={clock} settings={settings} compact summary={historyModel}/>}
          </>}
      </div>}
      {route==='#/account' && <div className="owner-account">
        {account}
        <PetSettings model={pet} extra={<OrbSettings model={rack}/>}/>
      </div>}
      {route==='#/focus' && <FocusPage clock={clock} history={historyModel} zone={zone} today={flow.today}
        settings={settings} retry={retryPreferences}/>}
    </main>
    {leaving && <Modal title="本机收藏尚未发布" close={()=>ask(false)}>
      <p>{model.warning || (model.draft?.sending?'请先核对上次提交结果。':'退出之前，可以先检查将要公开的内容。')}</p>
      <div className="row actions">
        <button onClick={()=>ask(false)}>取消退出</button>
        {(model.warning || model.draft?.sending) && <button onClick={exit}>保留恢复信息并退出</button>}
        <button disabled={!model.draft || model.busy || !!model.draft.sending}
          onClick={async()=>{if(await model.discard()) exit()}}>放弃并退出</button>
        <button className="primary" onClick={()=>{ask(false);reviewing(true);location.hash='#/bookmarks'}}>
          {model.enabled && !model.latest && !model.draft?.sending && !model.draft?.target?'先发布':'查看草稿'}</button>
      </div>
    </Modal>}
  </div></DirtyContext.Provider>
}
