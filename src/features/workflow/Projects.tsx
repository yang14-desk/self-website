import {useMemo,useState} from 'react'
import {Archive,ArrowLeft,Check,ChevronRight,Clock3,Folder,Plus} from 'lucide-react'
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

function ProjectTasks({flow,open,rows,label}:{rows:Task[],label:string}&Props){
  return <section className="panel">
    <h2>{label} <small>{rows.length}</small></h2>
    {!rows.length&&<p>暂无{label}</p>}
    {rows.map(t=>{
      const f=t.fields
      return <div key={t.id} className="task">
        <input type="checkbox" aria-label={(f.completed_at?'恢复 ':'完成 ')+f.title}
          checked={!!f.completed_at} onChange={()=>toggleTask(t,flow,open)}/>
        <button className="record-title" onClick={()=>open(t)}>
          <span>{f.title}</span>
          <span className="detail">{f.completed_at?'完成于 '+workDay(flow.zone,f.completed_at):
            [f.planned_on&&'计划 '+f.planned_on,f.due_on&&'截止 '+f.due_on,f.series_id&&'重复'].filter(Boolean).join(' · ')||'待安排'}</span>
        </button>
        <StepCount steps={f.steps}/>
        {!f.completed_at&&f.due_on&&<time className={f.due_on<=flow.today?'late':''}>{countdown(f.due_on,flow.today)}</time>}
      </div>
    })}
  </section>
}

export function ProjectBoard({flow,open}:Props){
  const [selected,select]=useState('')
  const {data,today,zone}=flow
  const items=useMemo(()=>projectSummaries(data,today,zone),[data,today,zone])
  const detail=items.find(item=>item.project.id===selected)
  function controls(p:Project){
    return <div className="project-tools">
      <button className="link" onClick={()=>open(p)}>编辑课题</button>
      {!p.fields.archived_at&&<button className="link" onClick={()=>{
        if(confirm('归档后保留已有任务，后续重复任务将归入「无课题」。确认归档？'))
          open({...p,fields:{...p.fields,archived_at:new Date().toISOString()}},true)
      }}><Archive size={14}/>归档</button>}
    </div>
  }
  if(detail){
    const {project:p}=detail
    return <div className="project-detail">
      <div className="row"><button className="return-projects" onClick={()=>select('')}><ArrowLeft size={16}/>全部课题</button>
        {!p.fields.archived_at&&<button className="primary" onClick={()=>open(newTask(null,p.id))}>新建任务</button>}</div>
      <section className="panel" data-color={p.fields.color??'blue'}>
        <div className="row"><h1><Folder size={22}/>{p.fields.name}{p.fields.archived_at?'（已归档）':''}</h1>{controls(p)}</div>
        {p.fields.description&&<p>{p.fields.description}</p>}
        <Stats item={detail}/>
      </section>
      <ProjectTasks flow={flow} open={open} rows={detail.active} label="待办任务"/>
      <ProjectTasks flow={flow} open={open} rows={detail.done} label="完成历史"/>
    </div>
  }
  return <div className="projects">
    <div className="row"><h1>课题</h1>
      <button className="primary" onClick={()=>open(fresh('projects',{name:'',archived_at:null,color:'blue'}))}><Plus size={16}/>新建课题</button>
    </div>
    {!items.length&&<p className="panel">暂无课题</p>}
    {['进行中','已归档'].map((group,i)=>{
      const cards=items.filter(s=>!!s.project.fields.archived_at===!!i)
      return cards.length>0&&<section key={group}>
        <h2>{group} <small>{cards.length}</small></h2>
        <div className="project-grid">{cards.map(item=>{
          const p=item.project
          return <article key={p.id} className="project" data-color={p.fields.color??'blue'}>
            <button className="project-open" aria-label={'查看课题 '+p.fields.name} onClick={()=>select(p.id)}>
              <span className="project-name"><Folder size={19}/>{p.fields.name}<ChevronRight size={16}/></span>
              <span className="abstract">{p.fields.description||'暂无说明'}</span>
            </button>
            <Stats item={item}/>
            <div className="row">{p.fields.archived_at?<span>已归档</span>:
              <button className="link" onClick={()=>open(newTask(null,p.id))}><Plus size={15}/>新建任务</button>}
              {controls(p)}</div>
          </article>
        })}</div>
      </section>
    })}
  </div>
}
