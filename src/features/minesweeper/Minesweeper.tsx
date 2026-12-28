import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type CSSProperties } from 'react'
import { Flag, Info, RotateCw, Timer, Trophy, X } from 'lucide-react'
import { applyAction, BEGINNER, DIFFICULTIES, difficultyOf, finalSeconds, mineCounter, newGame, statusOf, type Difficulty } from './upstream/engine/game'
import type { Intent } from './upstream/ui/press'
import license from './upstream/LICENSE?raw'
import { custom, occupied } from './model'
import { playClock, scoreBook, type Role } from './session'
import { Board } from './Board'
import { Display, Face, FlagPixel, TimerDisplay } from './Pixels'
import styles from './mines.css?inline'

type Overlay='custom'|'info'|{next:Difficulty}
const labels=['初级','中级','高级']
const statusText={ready:'准备开始',playing:'进行中',won:'排雷成功！',lost:'踩到雷了'}
const fresh=(difficulty:Difficulty)=>newGame(difficulty,{random:Math.random})

export default function Minesweeper({open,close,role,children}:{children:ReactNode,open:boolean,close:()=>void,role:Role}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const grid=useRef<HTMLDivElement>(null)
  const [game,setGame]=useState(()=>fresh(BEGINNER))
  const [round,restart]=useState(0)
  const [pressed,press]=useState(false)
  const [overlay,panel]=useState<Overlay>()
  const [error,warn]=useState('')
  const [visible,show]=useState(!document.hidden)
  const [clock]=useState(()=>playClock())
  const [book]=useState(()=>scoreBook(role))
  const difficulty=difficultyOf(game)
  const {width,height,mines}=difficulty
  const preset=DIFFICULTIES.includes(difficulty)
  const [score,record]=useState(()=>book.best(difficulty))
  const status=statusOf(game)
  const active=open && visible && !overlay
  const ended=status==='won'||status==='lost'

  useLayoutEffect(()=>{
    const el=dialog.current!
    if(!open) {
      el.close()
      panel(undefined)
      return
    }
    if(!el.open) el.showModal()
    const focus=overlay ? el.querySelector<HTMLElement>('.ms-panel input, .ms-panel button') : grid.current
    focus?.focus({preventScroll:true})
  },[open,round,overlay])

  useLayoutEffect(()=>{
    function visibility() {
      clock.setActive(open && !overlay && !document.hidden)
      show(!document.hidden)
    }
    visibility()
    document.addEventListener('visibilitychange',visibility)
    return ()=>{
      clock.setActive(false)
      document.removeEventListener('visibilitychange',visibility)
    }
  },[open,overlay,clock])

  useEffect(()=>{
    function sync(event:StorageEvent) {
      if(event.key===null || event.key===book.key(difficulty)) record(book.best(difficulty))
    }
    window.addEventListener('storage',sync)
    return ()=>window.removeEventListener('storage',sync)
  },[difficulty,book])

  function play(intent:Intent) {
    if(!active || ended) return
    const next=applyAction(game,{...intent,questionsEnabled:true,now:clock.read()})
    setGame(next)
    if(preset && statusOf(next)==='won') record(book.best(difficulty,finalSeconds(next)))
  }
  function begin(next:Difficulty) {
    setGame(fresh(next))
    record(book.best(next))
    press(false)
    restart(n=>n+1)
    panel(undefined)
  }
  function changeDifficulty(next:Difficulty) {
    if(occupied(game)) panel({next})
    else begin(next)
  }
  function dismiss() {
    dialog.current?.close()
    close()
  }
  return <dialog className="ms-window" data-large={preset && difficulty!==BEGINNER} aria-labelledby="ms-title" ref={dialog}
    style={{'--cols':width,'--rows':height} as CSSProperties}
    onCancel={event=>{event.preventDefault();if(overlay) panel(undefined);else dismiss()}}
    onKeyDown={e=>{
      if(e.key==='F2' && !overlay && !e.repeat && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault()
        begin(difficulty)
      }
    }}>
    {/* 样式随分包一起重试，避免网络恢复后只加载脚本。 */}
    <style>{styles}</style>
    {children}
    <div className="ms-heading">
      <div className="ms-icon"><Flag/></div>
      <div><h2 id="ms-title">扫雷</h2><p>Minesweeper</p></div>
      <button aria-label="说明与许可" title="说明与许可" onClick={()=>panel('info')} disabled={!!overlay}><Info size={18}/></button>
      <button aria-label="关闭扫雷" onClick={dismiss}><X size={21}/></button>
    </div>
    {overlay && <div className="ms-panel">
      {overlay==='info'?<>
        <h3>玩法与许可</h3>
        <p>翻开所有安全格即可获胜。数字表示周围八格的雷数。首翻安全，标记依次为红旗、问号、空白。旗数与数字一致时可以快开，插错旗仍会触雷。</p>
        <p>方向键移动，空格或 Enter 翻开或快开，F 标记，F2 重开。关闭或切到后台自动暂停，刷新清局。预设最佳用时按角色保存在此浏览器。</p>
        <pre tabIndex={0}>{license}</pre>
        <button className="ms-primary" onClick={()=>panel(undefined)}>返回棋盘</button>
      </>:overlay==='custom'?<form onSubmit={e=>{
        e.preventDefault()
        const data=new FormData(e.currentTarget)
        const next=custom(String(data.get('width')),String(data.get('height')),String(data.get('mines')))
        if(typeof next==='string') warn(next)
        else changeDifficulty(next)
      }}>
        <h3>自定义棋盘</h3>
        <div className="ms-fields">
          {([['宽','width',width],['高','height',height],['雷数','mines',mines]] as const).map(([name,key,value])=>
            <label key={key}>{name}<input name={key} inputMode="numeric" defaultValue={value} autoComplete="off"
              onChange={()=>warn('')}/></label>)}
        </div>
        {error?<p role="alert">{error}</p>:<p>宽 9–30，高 9–24，至少留一个安全格。</p>}
        <div className="ms-actions"><button type="button" onClick={()=>panel(undefined)}>取消</button>
          <button className="ms-primary">开始</button></div>
      </form>:<>
        <h3>放弃当前棋局？</h3>
        <p>已暂停计时。确认后将开始 {overlay.next.width} × {overlay.next.height}、{overlay.next.mines} 雷的新局。</p>
        <div className="ms-actions"><button onClick={()=>panel(undefined)}>取消</button>
          <button className="ms-primary" onClick={()=>begin(overlay.next)}>确认换局</button></div>
      </>}
    </div>}
    <div inert={!!overlay} className="ms-content">
      <div className="ms-levels" role="group" aria-label="难度">
        {DIFFICULTIES.map((d,i)=><button key={d.name} aria-pressed={difficulty===d}
          title={d.width+' × '+d.height+' · '+d.mines+' 雷'} onClick={()=>{if(d!==difficulty) changeDifficulty(d)}}>{labels[i]}</button>)}
        <button aria-pressed={!preset} onClick={()=>{warn('');panel('custom')}}>自定义</button>
      </div>
      <div className="ms-meter">
        <div><FlagPixel/><Display value={mineCounter(game)} label="剩余雷数"/></div>
        <button className="ms-raised" aria-label="笑脸重开" title="重新开始 (F2)" onClick={()=>begin(difficulty)}>
          <Face status={status} pressed={pressed}/>
        </button>
        <div><Timer/><TimerDisplay game={game} active={active} read={clock.read}/></div>
      </div>
      <Board key={round} {...{game,active,grid,play}} pressing={press}/>
      <div className="ms-hint" id="ms-help">
        <span role="status" className={ended?'ms-end':'sr-only'}>{statusText[status]}</span>
        {!ended && <><span className="ms-mouse">左键翻开　·　右键插旗　·　双击排雷</span>
          <span className="ms-touch">轻触翻开 · 长按标记 · 轻触数字快开</span></>}
      </div>
      <div className="ms-foot">
        <div>{preset?<><Trophy/>本机最佳 {score.value?score.value+' 秒':'—'}</>:
          <><Timer/>本局用时 <TimerDisplay game={game} active={active} read={clock.read} text/></>}</div>
        <button className="ms-primary" onClick={()=>begin(difficulty)}><RotateCw size={18}/>重新开始</button>
      </div>
      {score.temporary && <p className="ms-warning">本机成绩未保存，仅本次可用。</p>}
    </div>
  </dialog>
}
