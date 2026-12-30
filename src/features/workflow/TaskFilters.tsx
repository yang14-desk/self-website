import {useState,type ReactNode} from 'react'
import {SlidersHorizontal,ArrowDownWideNarrow} from 'lucide-react'
import {defaults,type Filters} from './board'
import {priorities,type Snapshot} from './model'

export function Projects({data,active=false}:{data:Snapshot,active?:boolean}) {
  return data.projects.filter(p=>!active||!p.fields.archived_at).map(p=>
    <option key={p.id} value={p.id}>{p.fields.name}{p.fields.archived_at?'（已归档）':''}</option>)
}
export function TaskFilters({data,history,value,change,children}:{
  data:Snapshot,history:boolean,value:Filters,change:(patch:Partial<Filters>)=>void,children?:ReactNode
}) {
  const advanced=Number(!!value.kind)+Number(!!value.period)
  const [more,setMore]=useState(!!advanced)
  const bind=(name:keyof Filters)=>({value:value[name],onChange:(e:React.ChangeEvent<HTMLSelectElement|HTMLInputElement>)=>change({[name]:e.target.value})})
  return <div className="task-filters">
    <select aria-label="按课题筛选" {...bind('project')}>
      <option value="">全部课题</option><option value="none">无课题</option><Projects data={data}/>
    </select>
    <select aria-label="按优先级筛选" {...bind('priority')}>
      <option value="">全部优先级</option>
      {Object.entries(priorities).map(([id,label])=><option value={id} key={id}>{label}优先级</option>)}
    </select>
    <button aria-expanded={more} onClick={()=>setMore(!more)}><SlidersHorizontal size={15}/>更多筛选{advanced?' · '+advanced:''}</button>
    <button className="reset" onClick={()=>{change(defaults);setMore(false)}}>清除筛选</button>
    {children}
    <label className="board-sort"><ArrowDownWideNarrow size={16}/>
      <select aria-label="组内排序" {...bind('sort')}>
        <option value="">{history?'完成时间':'智能排序'}</option>
        <option value="planned">计划日</option><option value="due">截止日</option>
        <option value="priority">优先级</option><option value="created">创建时间</option>
      </select>
    </label>
    {more&&<div className="extra-filters">
      <select aria-label="任务类型" {...bind('kind')}>
        <option value="">全部类型</option><option value="plain">普通任务</option><option value="repeat">重复任务</option>
      </select>
      {history?<span>完成日</span>:<select aria-label="日期依据" {...bind('field')}>
        <option value="planned_on">计划日</option><option value="due_on">截止日</option>
      </select>}
      <select aria-label="日期范围" {...bind('period')}>
        <option value="">不限日期</option><option value="today">今天</option>
        <option value="week">本周</option><option value="month">本月</option><option value="custom">自定义</option>
      </select>
      {value.period==='custom'&&<>
        <input type="date" aria-label="开始日期" {...bind('start')}/>至
        <input type="date" aria-label="结束日期" {...bind('end')}/>
        {value.start&&value.end&&value.start>value.end&&<span role="alert">结束日期不能早于开始日期</span>}
      </>}
    </div>}
  </div>
}
