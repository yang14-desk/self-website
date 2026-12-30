import {useLayoutEffect,useMemo,useRef,useState} from 'react'
import {BoardGroup,BoardLayout,BoardPanel,useBoardPanel} from './BoardLayout'
import type {Session} from './board'
import {Archive,ArrowLeft,Check,ChevronRight,Clock3,Folder,Plus,Trash2} from 'lucide-react'
import {colors,countdown,fresh,newTask,workDay,type Row,type Task} from './model'
import {projectSummaries} from './projectStats'
import {StepCount} from './Steps'
import {toggleTask} from './toggle'
import type {Action} from './repeat'
import type {Workflow} from './useWorkflow'
import './projects.css'

type Project=Row<'projects'>
type Summary=ReturnType<typeof projectSummaries>[number]
type Props={flow:Workflow,open:(row:Project|Task,immediate?:boolean,action?:Action)=>void}

export function ProjectFields({fields,edit}:{fields:Project['fields'],edit:(patch:Partial<Project['fields']>)=>void}) {
  return <>
    <label>课题名称<input autoFocus value={fields.name} onChange={e=>edit({name:e.target.value})}/></label>
    <label className="project-description">课题说明<textarea rows={4} maxLength={2000} value={fields.description??''}
      placeholder="记录研究目标、范围或下一阶段计划" onChange={e=>edit({description:e.target.value})}/></label>
    <div className="palette" role="group" aria-label="课题颜色">课题颜色
      <div>{Object.entries(colors).map(([key,label])=>{
        const on=key===(fields.color??'blue')
        return <button type="button" key={key} title={label} data-color={key} aria-label={label} aria-pressed={on}
          onClick={()=>edit({color:key as keyof typeof colors})}>{on&&<Check size={17}/>}</button>
      })}</div>
    </div>
  </>
}

function Stats({item}:{item:Summary}) {
  const {total,done,percent,today,late,nearest}=item
  return <>
    <div className="project-progress">{total?'已完成 '+done.length+' / '+total:'暂无任务'}
      {total>0&&<><b>{percent}%</b><progress aria-label="课题进度" value={done.length} max={total}/></>}
    </div>
    <div className="metrics">
      <span>今日 <b>{today}</b></span><span className={late?'late':''}>逾期 <b>{late}</b></span>
      <span><Clock3 size={14}/>{nearest?'最近截止 '+nearest:'暂无截止日期'}</span>
    </div>
  </>
}

function ProjectTasks({flow,open,rows}:{rows:Task[]}&Props){
  return <>
    {rows.map(t=>{
      const f=t.fields
      return <div key={t.id} className="task project-task">
        <input type="checkbox" aria-label={(f.completed_at?'恢复 ':'完成 ')+f.title}
          checked={!!f.completed_at} onChange={()=>toggleTask(t,flow,open)}/>
        <button className="record-title" onClick={()=>open(t)}>
          <span>{f.title}</span>
          <span className="detail">{f.completed_at?'完成于 '+workDay(flow.zone,f.completed_at):<>
            {f.planned_on&&<span>计划 {f.planned_on}</span>}
            {f.due_on&&<span>截止 {f.due_on}</span>}
            {f.series_id&&<span>重复</span>}
            {!f.planned_on&&!f.due_on&&'待安排'}
          </>}</span>
        </button>
        <StepCount steps={f.steps}/>
        {!f.completed_at&&f.due_on&&<time className={f.due_on<flow.today?'late':f.due_on===flow.today?'due-now':''}>{countdown(f.due_on,flow.today)}</time>}
      </div>
    })}
  </>
}

export function ProjectBoard({flow,open,session,remove,busy}:Props & {session:Session,remove:(p:Project)=>void,busy:boolean}){
  const [selected,select]=useState('')
  const {data,today,zone}=flow
  const items=useMemo(()=>projectSummaries(data,today,zone),[data,today,zone])
  const detail=items.find(item=>item.project.id===selected)
  const panel=useBoardPanel(session,detail?`project:${selected}`:'projects')
  const back=useRef<HTMLButtonElement>(null)
  const list=useRef<HTMLDivElement>(null)
  const origin=useRef('')
  useLayoutEffect(()=>{
    if(selected&&!detail) {
      select('')
      return
    }
    if(busy) return
    if(selected) back.current?.focus()
    else if(origin.current){
      const buttons=list.current?.querySelectorAll<HTMLButtonElement>('.project-open')
      const target=Array.from(buttons??[]).find(b=>b.dataset.id===origin.current)
      const next=target??buttons?.[0]??list.current?.querySelector<HTMLButtonElement>('.primary')
      next?.focus()
      origin.current=''
    }
  },[selected,detail?.project.id,busy])
  function confirmDelete({project,total}:Summary){
    const notes=data.notes.filter(n=>n.fields.project_id===project.id).length
    const message='确认删除课题「'+project.fields.name+'」？此操作无法撤销。\n\n'+
      '保留 '+total+' 条任务（含已完成）和 '+notes+' 条便签，仅解除与该课题的关联。重复任务将继续。'
    if(!confirm(message)) return
    origin.current=project.id
    remove(project)
  }
  function controls(item:Summary){
    const p=item.project
    return <div className="project-tools">
      <button className="link" disabled={busy} onClick={()=>open(p)}>编辑课题</button>
      {!p.fields.archived_at&&<button className="link" disabled={busy} onClick={()=>{
        if(confirm('归档后保留已有任务，后续重复任务将归入「无课题」。确认归档？'))
          open({...p,fields:{...p.fields,archived_at:new Date().toISOString()}},true)
      }}><Archive size={14}/>归档</button>}
      <button className="project-delete" aria-label={'删除课题 '+p.fields.name} title="删除课题" disabled={busy}
        onClick={()=>confirmDelete(item)}><Trash2 size={17}/></button>
    </div>
  }
  function details(item:Summary){
    const p=item.project
    const groups=[{name:'待办任务',rows:item.active},{name:'完成历史',rows:item.done}]
      .map(({name,rows})=>({name,rows:rows.filter(t=>panel.matches(t.fields.title))}))
    return <div className="project-detail">
      <div className="row board-tools">
        <button className="return-projects" ref={back} onClick={()=>select('')}><ArrowLeft size={16}/>全部课题</button>
        {!p.fields.archived_at&&<button className="primary" disabled={busy} onClick={()=>open(newTask(null,p.id))}><Plus size={16}/>新建任务</button>}
      </div>
      <div className="project-summary" data-color={p.fields.color??'blue'}>
        <div className="row"><h2><Folder size={20}/>{p.fields.name}{p.fields.archived_at?'（已归档）':''}</h2>{controls(item)}</div>
        {p.fields.description&&<p>{p.fields.description}</p>}
        <Stats item={item}/>
      </div>
      {groups.every(g=>!g.rows.length)&&panel.empty('暂无任务')}
      {groups.map(({name,rows})=>rows.length>0&&<BoardGroup key={name} {...panel.group(name)} count={rows.length}>
        <ProjectTasks flow={flow} open={open} rows={rows}/>
      </BoardGroup>)}
    </div>
  }
  const visible=items.filter(({project:{fields}})=>panel.matches(fields.name)||panel.matches(fields.description??''))
  return <BoardLayout flow={flow} view="#/tasks/projects"
    search={{...panel,placeholder:detail?'搜索课题内任务':'搜索课题名称或说明'}}>
    <BoardPanel name="课题">
      {detail?details(detail):<div className="projects" ref={list}>
        <div className="row board-tools"><h2>课题概览</h2>
          <button className="primary" onClick={()=>open(fresh('projects',{name:'',archived_at:null,color:'blue'}))}><Plus size={16}/>新建课题</button>
        </div>
        {!visible.length&&panel.empty('暂无课题')}
        {['进行中','已归档'].map((group,i)=>{
          const cards=visible.filter(s=>!!s.project.fields.archived_at===!!i)
          return cards.length>0&&<BoardGroup key={group} {...panel.group(group)} count={cards.length}>
            <div className="project-grid">{cards.map(item=>{
              const p=item.project
              return <article key={p.id} className="project" data-color={p.fields.color??'blue'}>
                <button className="project-open" aria-label={'查看课题 '+p.fields.name} data-id={p.id}
                  onClick={()=>{origin.current=p.id;select(p.id)}}>
                  <span className="project-name"><Folder size={19}/>{p.fields.name}<ChevronRight size={16}/></span>
                  <span className="abstract">{p.fields.description||'暂无说明'}</span>
                </button>
                <Stats item={item}/>
                <div className="row">{p.fields.archived_at?<span>已归档</span>:
                  <button className="link" disabled={busy} onClick={()=>open(newTask(null,p.id))}><Plus size={15}/>新建任务</button>}
                  {controls(item)}</div>
              </article>
            })}</div>
          </BoardGroup>
        })}
      </div>}
    </BoardPanel>
  </BoardLayout>
}
