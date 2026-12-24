import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react'
import { calendarDays, calendarIndex, counts, jumpMonth, monthLabel, moveDays, shortDate, weekday, weekdays, type Entry } from './calendar'
import { newTask, type Task } from './model'
import { useDraft } from './Draft'
import type { Workflow } from './useWorkflow'
import './calendar.css'

type Details=(row:Task,afterSave:()=>void)=>void
type Panel='jump'|'add'|null
type Cursor={selected:string,page:string}
const fullLabel=(day:string)=>day.slice(0,4)+'年'+shortDate(day)+' · 星期'+weekdays[weekday(day)]
const arrows:Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}

function Agenda({items,failed}:{items:Entry[],failed:boolean}) {
  return <div className="cal-agenda">
    {!items.length && <span>{failed?'暂时无法确认当天安排':'当天暂无安排'}</span>}
    {items.map(entry=><div key={entry.id} className={entry.forecast?'cal-forecast':undefined}>
      <i className={entry.forecast?'forecast-mark':entry.kind==='计划'?'plan':'due-mark'}/>
      <small>{entry.forecast?'预计':''}{entry.kind}</small><span>{entry.title}</span>
    </div>)}
  </div>
}

function MonthPicker({page,pick,close,today}:{page:string,pick:(year:number,month:number)=>void,close:()=>void,today:()=>void}) {
  const [year,setYear]=useState(page.slice(0,4))
  const valid=/^[1-9][0-9]{3}$/.test(year)
  const y=Number(year)
  return <div className="cal-pane" role="group" aria-label="选择年月">
    <div className="cal-line">
      <button aria-label="上一年" disabled={!valid||y===1000} onClick={()=>setYear(String(y-1))}><ChevronLeft/></button>
      <label><input aria-label="年份" autoFocus inputMode="numeric" maxLength={4} autoComplete="off"
        value={year} onFocus={e=>e.target.select()} onChange={e=>setYear(e.target.value)} aria-invalid={!valid}/> 年</label>
      <button aria-label="下一年" disabled={!valid||y===9999} onClick={()=>setYear(String(y+1))}><ChevronRight/></button>
      <button className="cal-close" aria-label="关闭年月选择" onClick={close}><X/></button>
    </div>
    <div className="cal-months">
      {Array.from({length:12},(_,i)=><button key={i} disabled={!valid}
        aria-pressed={year===page.slice(0,4)&&i+1===Number(page.slice(5,7))}
        onClick={()=>pick(y,i+1)}>{i+1}月</button>)}
    </div>
    <div className="cal-line"><small aria-live="polite">{valid?'选择月份即可跳转':'请输入 1000 至 9999 年'}</small>
      <button className="cal-link" onClick={today}>回到本月</button></div>
  </div>
}

// 未保存的日期各自保留 useDraft 实例。切换日期不会改变正在写入的计划日或重试 ID。
function DayInput({day,flow,active,release,details}:{details:Details,day:string,flow:Workflow,active:boolean,release:(day:string)=>void}) {
  const blank=()=>newTask(day)
  const input=useRef<HTMLInputElement>(null)
  const composing=useRef(false)
  const [saved,setSaved]=useState(false)
  const {draft,replace,edit,save,saving,dirty,issue,feedback}=useDraft(flow,blank,()=>{
    replace(blank())
    setSaved(true)
    input.current?.focus()
  })
  useEffect(()=>{if(!active && !dirty) release(day)},[active,dirty,day,release])
  if(!active) return null
  const title=draft.fields.title.trim()
  return <>
    {issue?<div className="sync" role="alert">任务存在冲突，请核对原任务。
      <button onClick={()=>replace(blank())}>放弃本次输入</button>
    </div>:saved?<div className="sync" aria-live="polite">已添加到 {day}</div>:feedback}
    <form className="cal-form" onSubmit={e=>{
      e.preventDefault()
      if(!title || issue || saving || composing.current) return
      void save(false,{...draft,fields:{...draft.fields,title,planned_on:day}})
    }}>
      <button type="button" className="open-details" disabled={saving||issue}
        onClick={()=>details(draft,()=>{replace(blank());setSaved(true)})}>详情</button>
      <input ref={input} autoFocus autoComplete="off" aria-label="选中日期的任务标题" readOnly={saving}
        value={draft.fields.title} placeholder={'添加'+shortDate(day)+'任务…'}
        onCompositionStart={()=>{composing.current=true}} onCompositionEnd={()=>{composing.current=false}}
        onChange={e=>{
          setSaved(false)
          if(e.target.value) edit({title:e.target.value})
          else replace(blank())
        }}/>
      <button disabled={!title||saving||issue}><Plus/>添加</button>
    </form>
  </>
}

export function HomeCalendar({flow,details}:{flow:Workflow,details:Details}) {
  const [weekly,setWeekly]=useState(false)
  const [cursor,setCursor]=useState<Cursor|null>(null)
  const [panel,setPanel]=useState<Panel>(null)
  const [draftDays,setDraftDays]=useState<string[]>([])
  const root=useRef<HTMLDivElement>(null)
  const heading=useRef<HTMLButtonElement>(null)
  const activeDay=useRef<HTMLButtonElement>(null)
  const focusDay=useRef(false)
  // 空游标跟随账号的今天。浏览、跳转或打开输入框时固定日期。
  const selected=cursor?.selected??flow.today
  const page=weekly?selected:cursor?.page??flow.today
  const days=useMemo(()=>calendarDays(page,weekly),[page,weekly])
  const index=useMemo(()=>calendarIndex(flow.data,{days,today:flow.today}),[flow.data.tasks,flow.data.events,days,flow.today])
  const items=index.get(selected)??[]
  const {plans,due}=counts(items)
  const expected=items.filter(i=>i.forecast).length
  const failed=flow.status==='failed'
  const release=useCallback((day:string)=>setDraftDays(days=>days.filter(d=>d!==day)),[])

  function navigate(day:string|null,focus=false) {
    focusDay.current=focus
    setCursor(day?{selected:day,page:day}:null)
    setPanel(null)
  }
  function switchView(week:boolean) {
    setWeekly(week)
    navigate(cursor?selected:null)
  }
  function turn(step:number) {
    navigate(weekly?moveDays(selected,7*step):jumpMonth(selected,Number(page.slice(0,4)),Number(page.slice(5,7))+step))
  }
  function add(day:string) {
    setCursor({selected:day,page:day})
    setDraftDays(days=>days.includes(day)?days:[...days,day])
    setPanel('add')
  }
  function close() {
    if(panel==='jump') heading.current?.focus()
    else focusDay.current=true
    setPanel(null)
  }
  useLayoutEffect(()=>{
    if(focusDay.current) {
      focusDay.current=false
      activeDay.current?.focus({preventScroll:true})
    }
  })
  useEffect(()=>{
    if(!panel) return
    function outside(e:Event) {
      if(!(e.target as Element)?.closest?.('.task-editor')&&!root.current?.contains(e.target as Node)) setPanel(null)
    }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('focusin',outside)
    return ()=>{
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('focusin',outside)
    }
  },[panel])

  const addButton=<button className="cal-link" onClick={()=>add(selected)}><Plus/>添加任务</button>
  return <div className="home-calendar" ref={root} role="region" aria-label="工作日历"
    onKeyDown={e=>{if(e.key==='Escape' && panel && !e.nativeEvent.isComposing) close()}}>
    <div className="cal-bar">
      <button className="cal-heading" ref={heading} aria-live="polite" title="选择年月"
        aria-expanded={panel==='jump'} onClick={()=>setPanel(panel==='jump'?null:'jump')}>
        {monthLabel(page)}<ChevronDown/>
      </button>
      <button aria-label={weekly?'上一周':'上一个月'} onClick={()=>turn(-1)}><ChevronLeft/></button>
      <button aria-label={weekly?'下一周':'下一个月'} onClick={()=>turn(1)}><ChevronRight/></button>
      <button className="cal-link" onClick={()=>navigate(null)}>今天</button>
      <div className="cal-switch">
        <button aria-pressed={weekly} onClick={()=>switchView(true)}>周</button>
        <button aria-pressed={!weekly} onClick={()=>switchView(false)}>月</button>
      </div>
    </div>
    {!panel && <>
      <div className="cal-labels" aria-hidden="true">{[...weekdays].map(w=><span key={w}>{w}</span>)}</div>
      <div className={'cal-days '+(weekly?'cal-week':'cal-month')} role="group" aria-label="选择日期"
        onKeyDown={e=>{
          const delta=arrows[e.key]
          if(delta) {e.preventDefault();navigate(moveDays(selected,delta),true)}
        }}>
        {days.map((day,i)=>{
          if(!day) return <span key={i}/>
          const {plans,due}=counts(index.get(day)??[])
          const forecasts=index.get(day)?.filter(i=>i.forecast)??[]
          const picked=day===selected
          return <button key={day} data-day={day} ref={picked?activeDay:undefined} tabIndex={picked?0:-1}
            className={!weekly&&day.slice(0,7)!==page.slice(0,7)?'cal-muted':''}
            aria-label={fullLabel(day)+(failed?'，数据可能不完整':'，计划 '+plans+'，截止 '+due+(forecasts.length?'，预计重复 '+forecasts.length:''))}
            aria-pressed={picked} aria-current={day===flow.today?'date':undefined} title={forecasts.length?'预计重复 · '+forecasts.map(i=>i.title).join('、'):'单击选中，双击添加任务'}
            onClick={e=>{
              // 邻月日期首次单击不翻页，保留原按钮接收原生双击。
              if(e.detail===0) add(day)
              else setCursor({selected:day,page})
            }} onDoubleClick={()=>add(day)}>
            {Number(day.slice(8))}
            <span className="cal-dots">{plans>0&&<i className="plan"/>}{due>0&&<i className="due-mark"/>}{forecasts.length>0&&<i className="forecast-mark"/>}</span>
          </button>
        })}
      </div>
      {weekly?<div className="cal-week-list" aria-live="polite">
        <div className="cal-line"><strong>{shortDate(selected)} · 星期{weekdays[weekday(selected)]}</strong>{addButton}</div>
        <Agenda key={selected} items={items} failed={failed}/>
      </div>:<div className="cal-line cal-summary">
        <button title="周视图看明细" aria-live="polite" onClick={()=>switchView(true)}>
          {shortDate(selected)} · {failed?'刷新失败':items.length?[(plans||due)?'计划 '+plans+' · 截止 '+due:'',expected?'预计 '+expected:''].filter(Boolean).join(' · '):'暂无安排'} ›
        </button>
        {addButton}
      </div>}
    </>}
    {panel==='jump' && <MonthPicker page={page} pick={(y,m)=>navigate(jumpMonth(selected,y,m),true)}
      close={close} today={()=>navigate(null,true)}/>}
    <div className="cal-pane" hidden={panel!=='add'}>
      {panel==='add' && <>
        <div className="cal-line"><strong>{fullLabel(selected)}</strong>
          <button aria-label="关闭当天安排" onClick={close}><X/></button></div>
        <Agenda items={items} failed={failed}/>
      </>}
      {draftDays.map(day=><DayInput key={day} day={day} flow={flow} active={panel==='add'&&day===selected} release={release} details={details}/>)}
    </div>
  </div>
}
