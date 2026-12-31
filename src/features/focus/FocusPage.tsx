import {useEffect,useMemo,useState,type ComponentProps} from 'react'
import {CalendarDays,ChartNoAxesColumn,ChevronLeft,ChevronRight,Hourglass,Timer,Trash2} from 'lucide-react'
import {Modal} from '../bookmarks/Editor'
import {jumpMonth,monthLabel,moveDays,shortDate,weekday,weekdays} from '../workflow/calendar'
import {workDay} from '../workflow/model'
import {Focus} from './Focus'
import {elapsed,stopwatch,type Round} from './clock'
import {aggregate,duration,emptyDay,first,last,level,total,type Day,type Entry} from './history'
import type {useHistory} from './useHistory'
import './focus.css'

type Model=ReturnType<typeof useHistory>
type Props=ComponentProps<typeof Focus>&{history:Model,zone?:string,today:string}
function Current({round,zone}:{round:Round,zone:string}){
  const [,tick]=useState(0)
  useEffect(()=>{
    if(round.state!=='running')return
    const timer=setInterval(()=>tick(t=>t+1),500)
    return ()=>clearInterval(timer)
  },[round.state])
  if(round.phase==='rest')return <>休息时间不计入专注</>
  if(round.state==='ready')return <>本轮结束后更新统计</>
  const start=round.spans?.[0]?.[0]??round.since
  return <>本轮已专注 {stopwatch(elapsed(round,Date.now()))}
    {round.free&&start!==undefined&&<> · {shortDate(workDay(zone,new Date(start)))} {timeOf(start,zone)} 开始</>}</>
}
function timeOf(t:number,zone:string){
  return new Intl.DateTimeFormat('zh-CN',{timeZone:zone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(t)
}
function Summary({day,round,history,zone,pending,today}:{day?:Day,round:Round,history:Model,zone:string,pending:number,today:string}){
  const m=Math.floor((day?.ms??0)/60000)
  const parts=day?.details??[]
  const early=parts.filter(x=>x.entry.reason==='early'&&workDay(zone,new Date(last(x.entry)))===today).length
  return <section className="panel fc-summary">
    <div className="fc-head"><h2><ChartNoAxesColumn/>今日专注</h2><span>{shortDate(today)} 周{weekdays[weekday(today)]}</span></div>
    <div className="fc-figures" aria-live="polite">
      <div>专注时长<div>{!day?'—':day.ms>0&&!m?'不足 1 分钟':<>{m>=60&&<><b>{Math.floor(m/60)}</b> 小时 </>}<b>{m%60}</b> 分钟</>}</div></div>
      <div>完成次数<div><b>{day?.count??'—'}</b> 次</div></div>
    </div>
    <div className="fc-split">
      <span><Timer/>番茄钟 <b>{day?parts.filter(x=>x.count&&x.entry.mode==='pomodoro').length:'—'} 次</b></span>
      <span><Hourglass/>自由计时 <b>{day?parts.filter(x=>x.count&&x.entry.mode==='free').length:'—'} 次</b></span>
      <span>提前结束 <b>{day?early:'—'} 次</b></span>
    </div>
    <div className="fc-now"><Current round={round} zone={zone}/></div>
    <div className="fc-sync" role="status">
      {history.failed?<><span>{pending?'有 '+pending+' 条记录待同步':'读取失败，数据可能不是最新'}</span>
        <button className="link" onClick={()=>void history.refresh()}>重试同步</button></>:
        history.saving||pending?'同步中…':!history.book?'正在读取…':history.demo?'示例数据 · 仅保存在本机':'已同步'}
      <span>{zone}</span>
    </div>
  </section>
}

function Details({day,date,zone,history,waiting,since}:{day:Day,date:string,zone:string,history:Model,waiting:Set<string>,since:string}){
  const [target,ask]=useState<Entry>()
  const [busy,setBusy]=useState(false),[error,fail]=useState(false)
  const local=(ms:number)=>workDay(zone,new Date(ms))
  async function remove(){
    if(!target||busy)return
    setBusy(true)
    try{await history.remove(target.id);ask(undefined)}
    catch{fail(true)}
    finally{setBusy(false)}
  }
  return <div className="fc-detail">
    <div className="fc-head"><h3>{shortDate(date)}　周{weekdays[weekday(date)]}</h3>
      <span>{duration(day.ms)} · 完成 {day.count} 次</span></div>
    {!day.details.length?<p>{date<since?'当天尚未启用记录':'当天没有专注记录'}</p>:day.details.map(({entry:e,ms,count,overlap})=>{
      const a=first(e),b=last(e),active=total(e.spans),pause=b-a-active
      const cross=local(a)!==local(b)
      const free=e.mode==='free'
      const label=free?'自由计时':'番茄钟'
      const status=count?'已完成':cross&&date!==local(b)?'跨日':free?'未满 5 分钟':'提前结束'
      return <div className="fc-item" key={e.id}>
        <span className={'fc-icon'+(free?' free':'')}>{free?<Hourglass/>:<Timer/>}</span>
        <div><strong>{label}</strong> <small>{waiting.has(e.id)?'待同步':status}</small>
          <div>{cross?shortDate(local(a))+' ':''}{timeOf(a,zone)} – {cross?shortDate(local(b))+' ':''}{timeOf(b,zone)}</div>
          {cross&&<div>整轮 {duration(active,true)} · 当天 {count} 次</div>}
          {pause>0&&<div>暂停 {duration(pause,true)}</div>}
          {overlap&&<div>重叠时段仅累计一次</div>}
        </div>
        <strong>{duration(ms,true)}</strong>
        <button aria-label={'删除'+timeOf(a,zone)+'的'+label} disabled={waiting.has(e.id)} onClick={()=>{fail(false);ask(e)}}><Trash2/></button>
      </div>
    })}
    {target&&<Modal title="删除整轮专注？" close={()=>{if(!busy)ask(undefined)}}>
      <p>{local(first(target))} {timeOf(first(target),zone)} 至 {local(last(target))} {timeOf(last(target),zone)}，共 {duration(total(target.spans),true)}。涉及日期的统计将重新计算，删除后无法恢复。</p>
      {error&&<p role="alert">删除未确认，请重试或重新读取记录。</p>}
      <div className="row actions"><button disabled={busy} onClick={()=>ask(undefined)}>取消</button>
        <button className="danger" disabled={busy} onClick={()=>void remove()}>{busy?'正在删除…':'确认删除'}</button></div>
    </Modal>}
  </div>
}
function yearDates(year:string){
  const start=year+'-01-01',len=(Date.parse(year+'-12-31')-Date.parse(start))/86400000+1
  return Array.from({length:len},(_,i)=>moveDays(start,i))
}
function Calendar({days,today,zone,history,waiting}:{days:Map<string,Day>,today:string,zone:string,history:Model,waiting:Set<string>}){
  const [picked,pick]=useState<string>()
  const date=picked&&picked<today?picked:today
  const [yearly,setYear]=useState(false),[count,byCount]=useState(false)
  const year=date.slice(0,4),month=date.slice(0,7)
  const since=workDay(zone,new Date(history.book!.since))
  const all=useMemo(()=>yearDates(year),[year])
  const dates=yearly?all:all.filter(d=>d.startsWith(month))
  const value=(d:string)=>days.get(d)?.[count?'count':'ms']??0
  const amount=dates.reduce((n,d)=>n+value(d),0)
  const select=(d:string)=>pick(d>=today?undefined:d)
  const step=(n:number)=>jumpMonth(date,Number(year),Number(date.slice(5,7))+n*(yearly?12:1))
  const labels=count?['0','1','2–3','4–5','≥6 次']:['0','<30','30–59','60–119','≥120 分']
  function cell(d:string,i:number){
    const info=days.get(d)??emptyDay()
    const before=d<since&&!days.has(d)
    const label=d+'，'+(before?'未记录':duration(info.ms,true)+'，完成 '+info.count+' 次')
    const style=i===0?yearly?{gridRowStart:weekday(d)+1}:{gridColumnStart:weekday(d)+1}:undefined
    if(d>today)return <span key={d} style={style} className="fc-future">{!yearly&&Number(d.slice(8))}</span>
    return <button key={d} style={style} aria-label={label} title={label} aria-pressed={d===date} tabIndex={d===date?0:-1}
      aria-current={d===today?'date':undefined} data-day={d}
      className={'fc-cell '+(before?'fc-missing':'fc-l'+level(value(d),count))}
      onClick={()=>select(d)} onKeyDown={e=>{
        const move:Record<string,number>=yearly?{ArrowRight:7,ArrowLeft:-7,ArrowUp:-1,ArrowDown:1}:{ArrowRight:1,ArrowLeft:-1,ArrowUp:-7,ArrowDown:7}
        const delta=move[e.key]
        if(!delta)return
        e.preventDefault()
        const next=moveDays(d,delta)
        if(next>today)return
        const scope=e.currentTarget.closest('.fc-map')
        select(next)
        requestAnimationFrame(()=>{
          const cells=scope?.querySelectorAll<HTMLButtonElement>('[data-day="'+next+'"]')
          if(cells)Array.from(cells).find(el=>el.getClientRects().length)?.focus()
        })
      }}>{!yearly&&Number(d.slice(8))}</button>
  }
  const annual=(list:string[])=>{
    const columns=Math.ceil((list.length+weekday(list[0]))/7)
    return <div className="fc-year">
      <div className="fc-months" style={{gridTemplateColumns:'repeat('+columns+',1fr)'}}>
        {list.filter(d=>d.endsWith('-01')).map(d=><span key={d} style={{gridColumnStart:Math.floor((list.indexOf(d)+weekday(list[0]))/7)+1}}>{Number(d.slice(5,7))}月</span>)}
      </div>
      <div className="fc-weekdays">{[...weekdays].map(d=><span key={d}>{d}</span>)}</div>
      <div className="fc-year-grid" style={{gridTemplateColumns:'repeat('+columns+',minmax(0,1fr))'}}>{list.map(cell)}</div>
    </div>
  }
  return <section className={'panel fc-calendar'+(yearly?' annual':'')}>
    <div className="fc-head">
      <h2><CalendarDays/>专注日历</h2>
      <div className="fc-toolbar">
        <div className="fc-toggle" role="group" aria-label="热图指标">
          <button aria-pressed={!count} onClick={()=>byCount(false)}>专注时长</button>
          <button aria-pressed={count} onClick={()=>byCount(true)}>完成次数</button>
        </div>
        <div className="fc-toggle" role="group" aria-label="日期范围">
          <button aria-pressed={!yearly} onClick={()=>setYear(false)}>月</button>
          <button aria-pressed={yearly} onClick={()=>setYear(true)}>年</button>
        </div>
      </div>
    </div>
    <div className="fc-body">
      <div className="fc-map">
        <div className="fc-head">
          <div className="fc-nav">
            <button aria-label={yearly?'上一年':'上个月'} disabled={step(-1)===date} onClick={()=>select(step(-1))}><ChevronLeft/></button>
            <label>{yearly?year+'年':monthLabel(date)}
              <input aria-label="跳转年月" type="month" min="1000-01" max={today.slice(0,7)} value={month}
                onClick={e=>{try{e.currentTarget.showPicker()}catch{/* 键盘仍可编辑 */}}}
                onChange={e=>{const v=e.target.value;if(v&&v>='1000-01'&&v<=today.slice(0,7))select(jumpMonth(date,+v.slice(0,4),+v.slice(5)))}}/>
            </label>
            <button aria-label={yearly?'下一年':'下个月'} disabled={step(1).slice(0,yearly?4:7)>today.slice(0,yearly?4:7)} onClick={()=>select(step(1))}><ChevronRight/></button>
            <button className="fc-return" onClick={()=>pick(undefined)}>今天</button>
          </div>
          <span>{yearly?'全年':'全月'} {count?amount+' 次':duration(amount)}</span>
        </div>
        {yearly?<><div className="fc-wide">{annual(all)}</div>
          <div className="fc-quarters">{[0,1,2,3].map(q=><div key={q}>{annual(all.filter(d=>Math.floor((+d.slice(5,7)-1)/3)===q))}</div>)}</div></>:
          <div className="fc-month">{[...weekdays].map(d=><span key={d}>{d}</span>)}{dates.map(cell)}</div>}
        <div className="fc-key">{labels.map((l,i)=><span key={i}><i className={'fc-l'+i}/>{l}</span>)}
          {dates[0]<since&&<span><i className="fc-missing"/>未记录</span>}</div>
      </div>
      <Details day={days.get(date)??emptyDay()} date={date} zone={zone} history={history} waiting={waiting} since={since}/>
    </div>
  </section>
}
export function FocusPage({history,zone,today,...props}:Props){
  const queue=props.clock.queue
  const days=useMemo(()=>{
    if(!history.book||!zone)return
    const rows=new Map(history.book.rows.map(row=>[row.id,row]))
    for(const item of queue)rows.set(item.id,item)
    return aggregate([...rows.values()],zone)
  },[history.book,zone,queue])
  return <div className="research fc-page">
    <div className="fc-top">
      <Focus {...props}/>
      {zone&&<Summary day={days&&(days.get(today)??emptyDay())} round={props.clock.round}
        history={history} zone={zone} pending={queue.length} today={today}/>}
    </div>
    {history.failed&&!history.book&&zone&&queue.length>0&&<section className="panel">
      <h2>本机待同步</h2>
      {queue.map(row=><p key={row.id}>{workDay(zone,new Date(first(row)))} {timeOf(first(row),zone)} · {duration(total(row.spans),true)}</p>)}
    </section>}
    {days&&zone&&<Calendar days={days} history={history} zone={zone} today={today} waiting={new Set(queue.map(x=>x.id))}/>}
  </div>
}
