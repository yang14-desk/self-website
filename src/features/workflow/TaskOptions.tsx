import {useState} from 'react'
import {CalendarDays, Repeat2, StickyNote} from 'lucide-react'
import {weekday,weekdays} from './calendar'
import {base,describeRule,following,occurrence,problem,units,type Rule} from './repeat'
import type {Task} from './model'
import './taskOptions.css'

type Fields=Task['fields']
type Edit=(patch:Partial<Fields>)=>void
const workdays=[0,1,2,3,4]
const dayOf=(date:string)=>date?[weekday(date)]:[]
export function changeDates(f:Fields,patch:Partial<Fields>,one:boolean) {
  const anchor=base({...f,...patch})??''
  const r=f.repeat_rule
  if(!r||one||base(f)===anchor) return patch
  const days=r.unit==='week'&&r.days.length<=1?dayOf(anchor):r.days
  return {...patch,occurrence_on:anchor,repeat_rule:{...r,anchor,days}}
}

function Preview({f,today,one}:{f:Fields,today:string,one:boolean}) {
  const error=problem(f)
  if(error) return <p className="rule-error" role="alert">{error}</p>
  const dates=[f]
  while(dates.length<3) {
    const day=following(dates.at(-1)!,today)
    if(!day) break
    dates.push(occurrence(f,day))
  }
  return <div className="task-preview" aria-live="polite">
    <strong><Repeat2 size={17}/>{describeRule(f.repeat_rule!)}</strong>
    <ol>{dates.map((t,i)=>{
      const d=base(t)!
      return <li key={i}>
        <span>{i?'预计':'本次'}</span>
        <div><b>{d}　周{weekdays[weekday(d)]}</b>
        <small>{t.planned_on?'计划':'截止'}{t.planned_on&&t.due_on?' · 截止 '+t.due_on:''}</small></div>
      </li>
    })}</ol>
    <p>{one?'仅修改本次，后续沿用原安排。':dates.length===1?'本次是最后一次。':'完成或跳过后生成下一次。'}</p>
  </div>
}
export function TaskOptions({fields:f,edit,today,one,scope,original,history}:{
  fields:Fields,edit:Edit,today:string,one:boolean,scope:(one:boolean)=>void,original:Fields,history:boolean
}) {
  const r=f.repeat_rule
  const [custom,setCustom]=useState(!!r)
  const anchor=base(f)??''
  function choose(value:string){
    setCustom(value==='custom')
    if(value==='none') {edit({repeat_rule:null});return}
    const unit=value==='work'||value==='custom'?'week':value as Rule['unit']
    edit({repeat_rule:{unit,every:1,anchor,end:r?.end??null,copy:r?.copy??true,
      days:value==='work'?workdays:unit==='week'?dayOf(anchor):[]},occurrence_on:anchor})
  }
  function update(patch:Partial<Rule>,restart=false) {
    if(!r) return
    edit({repeat_rule:{...r,...patch,anchor:restart?anchor:r.anchor},...(restart?{occurrence_on:anchor}:{})})
  }
  const preset=!r?'none':custom?'custom':r.unit==='week'&&r.days.length===5?'work':r.unit
  return <>
    {f.series_id&&!history&&<label className="span-all">修改范围
      <select value={one?'one':'all'} onChange={e=>{
        const single=e.target.value==='one'
        scope(single)
        if(single) {setCustom(true);edit({repeat_rule:original.repeat_rule,occurrence_on:original.occurrence_on})}
        else if(f.repeat_rule) update({days:f.repeat_rule.days.length===1?dayOf(anchor):f.repeat_rule.days},true)
      }}>
        <option value="all">本次及以后</option><option value="one">仅本次</option>
      </select>
    </label>}
    {!history&&!f.completed_at&&<label className={r?'':'span-all'}>重复
      <select aria-label="重复" value={preset} disabled={one} onChange={e=>choose(e.target.value)}>
        <option value="none">{f.series_id?'停止重复，保留本次':'不重复'}</option>
        <option value="day">每天</option><option value="work">每周一至周五</option>
        <option value="week">每周</option><option value="month">每月</option>
        <option value="year">每年</option><option value="custom">自定义</option>
      </select>
    </label>}
    {r&&!history&&<label>结束日期（含当天）<input type="date" value={r.end??''} disabled={one}
      onChange={e=>update({end:e.target.value||null})}/></label>}
    {r&&custom&&!one&&!history&&<div className="span-all custom-rule">
      <div>每 <input type="number" aria-label="重复间隔" required min="1" max="99" value={r.every||''}
        onChange={e=>update({every:Number(e.target.value)},true)}/>
        <select aria-label="周期单位" value={r.unit} onChange={e=>{
          const unit=e.target.value as Rule['unit']
          update({unit,days:unit==='week'?dayOf(anchor):[]},true)
        }}>{Object.entries(units).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
      </div>
      {r.unit==='week'&&<div role="group" aria-label="重复星期" className="rule-days">{[...weekdays].map((label,i)=>
        <button key={i} type="button" aria-label={'周'+label} aria-pressed={r.days.includes(i)}
          onClick={()=>update({days:r.days.includes(i)?r.days.filter(v=>v!==i):[...r.days,i].sort()},true)}>{label}</button>)}</div>}
    </div>}
    <div className="task-side span-all">
      {r&&(history?<strong>{describeRule(r)} · 已完成</strong>:<>
        <h3><CalendarDays size={17}/>日期预览</h3>
        <Preview f={{...f,carry:one?original.carry??original:null}} today={today} one={one}/>
      </>)}
      <label><span><StickyNote size={16}/>备注</span>
        <textarea aria-label="备注" value={f.note??''} rows={3} maxLength={4000} placeholder="添加准备事项、链接或背景信息…"
          onChange={e=>edit({note:e.target.value||null})}/>
      </label>
      {!history&&<div className="note-tools">
        {r&&!one&&<label><input type="checkbox" checked={r.copy} onChange={e=>update({copy:e.target.checked})}/>后续任务沿用备注</label>}
        <button type="button" disabled={!f.note} onClick={()=>edit({note:null})}>清空备注</button>
      </div>}
    </div>
  </>
}
