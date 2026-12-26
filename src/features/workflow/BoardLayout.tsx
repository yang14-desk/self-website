import {useState,type ReactNode,type Ref} from 'react'
import {ChevronDown,Search} from 'lucide-react'
import {taskViews} from '../../app/routes'
import type {Session,PanelKey} from './board'
import {taskLists} from './model'
import type {Workflow} from './useWorkflow'
import './board.css'

const tabs={...taskViews,'#/deadlines':'截止日期'}
type HeaderProps={
  flow:Workflow,view:keyof typeof tabs,children:ReactNode,ref?:Ref<HTMLDivElement>,
  progress?:Pick<ReturnType<typeof taskLists>,'count'|'total'|'progress'>,
  search:{query:string,change:(query:string)=>void,placeholder:string,label?:string}
}
export function BoardLayout({flow,view,children,ref,progress,search}:HeaderProps){
  const list=progress??taskLists(flow.data.tasks,flow.today,flow.zone)
  const date=flow.now.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long',timeZone:flow.zone})
  return <div className="task-board" ref={ref}>
    <div className="board-heading">
      <h1 tabIndex={-1}>任务</h1>
      <span>{date}</span>
      <div className="daily" role="status">{list.total?'今日'+list.progress:list.progress}
        {!!list.total&&<progress max={list.total} value={list.count}/>}
      </div>
      <label className="board-search"><Search size={17}/>
        <input type="search" autoComplete="off" placeholder={search.placeholder} aria-label={search.label??search.placeholder}
          value={search.query} onChange={e=>search.change(e.target.value)}/>
      </label>
    </div>
    <div className="views" role="group" aria-label="任务视图">{Object.entries(tabs).map(([hash,name])=>
      <a key={hash} href={hash} aria-current={view===hash?'page':undefined}>{name}</a>)}</div>
    {children}
  </div>
}

export function BoardPanel({name,children}:{name:string,children:ReactNode}){
  return <section className="panel board-list" aria-label={name}>{children}</section>
}

type GroupProps={name:string,count:number,collapsed?:boolean,toggle:()=>void,children:ReactNode}
export function BoardGroup({name,count,collapsed,toggle,children}:GroupProps){
  return <div className="task-group">
    <h3><button className={name.includes('逾期')?'late':''} aria-expanded={!collapsed} onClick={toggle}>
      <ChevronDown size={16}/><span>{name}</span><small>{count}</small>
    </button></h3>
    {!collapsed&&children}
  </div>
}

// 路由切换时视图会重新挂载。搜索和折叠只随站主会话保留，课题详情各自独立。
export function useBoardPanel(session:Session,key:PanelKey){
  const [panels,setPanels]=useState(session.panels??{})
  const state=panels[key]??{query:'',folded:{}}
  function update(patch:Partial<typeof state>){
    const next={...panels,[key]:{...state,...patch}}
    session.panels=next
    setPanels(next)
  }
  const query=state.query.trim().toLowerCase()
  const change=(value:string)=>update({query:value})
  return {
    query:state.query,change,
    matches:(text:string)=>text.toLowerCase().includes(query),
    group:(name:string)=>({
      name,collapsed:state.folded[name],
      toggle:()=>update({folded:{...state.folded,[name]:!state.folded[name]}})
    }),
    empty:(message:string)=> <p className="board-empty">{query?<>没有匹配的结果
      <button className="link" onClick={()=>change('')}>清除搜索</button></>:message}</p>
  }
}
