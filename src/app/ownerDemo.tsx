import {sampleNotes} from './sampleNotes'
import {weekday,moveDays} from '../features/workflow/calendar'
import {following,occurrence,restorable,template,base} from '../features/workflow/repeat'
import { clearTimer } from './device'
import { useState } from 'react'
import {sampleFocus} from './sampleFocus'
import Workspace from './Workspace'
import { empty, fresh, newTask, workDay, type Snapshot } from '../features/workflow/model'
import type { Repository } from '../features/workflow/repository'

const zone='Asia/Shanghai'
function demoRepo():Repository {
  const day=workDay(zone)
  const tasks=([
    ['整理组会汇报图表','high',0],['核对测序样本编号','medium',1],
    ['阅读两篇参考文献','low'],['更新实验记录','medium',3],
    ['汇总本周进展','low',5],['预约仪器','medium'],
  ] as const).map(([title,priority,days],index)=>{
    const task=newTask(day)
    task.version=1
    task.updated_at=new Date().toISOString()
    task.fields={...task.fields,title,priority,completed_at:index===5?task.updated_at:null,
      due_on:days===undefined?null:new Date(Date.parse(day)+days*86400000).toISOString().slice(0,10)}
    if(index===0) Object.assign(task.fields,{
      repeat_rule:{anchor:day,unit:'week',every:2,days:[weekday(day)],end:null,copy:true},
      note:'准备进度图和下阶段计划。\n会前核对共享文档。',series_id:crypto.randomUUID(),occurrence_on:day,
    })
    return task
  })
  const projects:Snapshot['projects']=[]
  const events:Snapshot['events']=[]
  if(new URLSearchParams(location.search).has('sample')){
    const [paper,lab,archived]=['论文写作','实验记录','春季调研'].map((name,i)=>
      ({...fresh('projects',{name,archived_at:i===2?new Date().toISOString():null}),version:1}))
    Object.assign(paper.fields,{color:'blue',description:'整理图表与补充材料，完成初稿并准备组会讨论。'})
    Object.assign(lab.fields,{color:'teal',description:'每周核对实验记录、样本编号和仪器使用情况。'})
    Object.assign(archived.fields,{color:'violet',description:'整理春季问卷与回收记录。'})
    projects.push(paper,lab,archived)
    for(const [title,offset,handled] of [['研究方法研讨会报名',0,false],['提交会议摘要',3,false],['预约会议室',-2,true]] as const){
      const event=fresh('events',{title,due_on:moveDays(day,offset),resolved_at:handled?new Date().toISOString():null})
      events.push({...event,version:1,updated_at:new Date().toISOString()})
    }
    tasks[5].fields.project_id=lab.id
    const checklist=(titles:string[])=>titles.map((title,i)=>({title,id:crypto.randomUUID(),completed_at:i?null:new Date().toISOString()}))
    tasks[0].fields.steps=checklist(['更新进度图','补充下阶段计划'])
    tasks[0].fields.project_id=paper.id
    tasks[1].fields.project_id=lab.id
    tasks[2].fields.project_id=paper.id
    tasks[3].fields.project_id=lab.id
    tasks[3].fields.note='整理本周实验数据，附上仪器使用记录。'
    tasks[4].fields.project_id=paper.id
    for(const [title,plan,due,project,priority,note] of [
      ['补交实验记录',-3,-1,lab,'high','核对缺失的记录页并补齐编号。'],
      ['整理论文图表',0,2,paper,'high','按章节核对图号、图例和数据来源。\n检查英文标注与正文中的引用。'],
      ['准备下周汇报',1,4,paper,'medium',null],
      ['复核问卷回收记录',-1,5,archived,'low',null],
      ['梳理文献索引',null,null,null,'low',null],
      ['核对补充材料中的缩写、单位和图表注释，并将修订记录整理成便于组会讨论的清单',15,null,paper,'medium',null],
    ] as const) {
      const t=newTask(plan===null?null:moveDays(day,plan),project?.id)
      t.fields={...t.fields,title,priority,note,due_on:due===null?null:moveDays(day,due)}
      if(title==='整理论文图表') t.fields.steps=checklist(['核对图表编号','统一图例与英文标注','检查正文引用'])
      tasks.push({...t,version:1,updated_at:new Date().toISOString()})
    }
  }
  tasks.forEach((t,i)=>{t.created_at=new Date(Date.now()-i*60000).toISOString()})
  let data:Snapshot={...empty,tasks,projects,events,notes:new URLSearchParams(location.search).has('sample')?sampleNotes(day,projects):[]}
  return {
    async load(){return data},
    async write(row,remove,_signal,command,patch){
      if(row.table==='tasks'&&command){
        const {action}=command
        const original=data.tasks.find(t=>t.id===row.id)
        if(original&&original.version!==row.version) return {status:'conflict',row:original}
        const f=original?.fields??row.fields
        const saved={...row,created_at:row.created_at??new Date().toISOString(),fields:{...row.fields},version:row.version+1,updated_at:new Date().toISOString()}
        let added,removed:string|undefined
        if(action==='delete'||action==='skip') removed=row.id
        if(action==='save') {
          saved.fields.series_id=f.series_id??crypto.randomUUID()
          saved.fields.occurrence_on=base(saved.fields)
          saved.fields.carry=null
        } else if(action==='one') {
          saved.fields.carry=f.carry??{...template(f),step_titles:f.steps?.map(s=>s.title)??[]}
          saved.fields.repeat_rule=f.repeat_rule
          saved.fields.occurrence_on=f.occurrence_on
        } else if(action==='detach'||action==='stop') {
          saved.fields={...template(saved.fields),steps:saved.fields.steps,completed_at:null}
        }
        if(action==='skip'||action==='complete'||command.finish){
          const source=command.finish?saved.fields:f
          saved.fields={...source,completed_at:saved.updated_at}
          const next=following(source,workDay(zone))
          if(next) {
            const titles=source.carry?.step_titles??source.steps?.map(s=>s.title)??[]
            const fields=occurrence(source,next)
            if(data.projects.some(p=>p.id===fields.project_id&&p.fields.archived_at)) fields.project_id=null
            added={...newTask(next),created_at:saved.updated_at,version:1,updated_at:saved.updated_at,
              fields:{...fields,previous_id:row.id,steps:titles.map(title=>({title,id:crypto.randomUUID(),completed_at:null}))}}
          }
        } else if(action==='restore') {
          const child=restorable(saved,data.tasks)
          if(!child&&original) return {status:'conflict',row:original}
          removed=child?.id
          saved.fields.completed_at=null
        }
        const tasks=data.tasks.filter(t=>t.id!==row.id&&t.id!==removed)
        if(removed!==row.id) tasks.unshift(saved)
        if(added) tasks.unshift(added)
        data={...data,tasks}
        return removed===row.id?{status:'deleted',row:null,added,removed}:{status:'saved',row:saved,added,removed}
      }
      if(row.table==='projects'&&remove){
        const current=data.projects.find(p=>p.id===row.id)
        if(!current) return {status:'missing',row:null}
        if(current.version!==row.version) return {status:'conflict',row:current}
        const updated_at=new Date().toISOString()
        data={...data,
          tasks:data.tasks.map(t=>{
            const f=t.fields
            if(f.project_id!==row.id&&f.carry?.project_id!==row.id) return t
            return {...t,updated_at,version:t.version+1,fields:{...f,
              project_id:f.project_id===row.id?null:f.project_id,
              carry:f.carry?.project_id===row.id?{...f.carry,project_id:null}:f.carry}}
          }),
          notes:data.notes.map(n=>n.fields.project_id!==row.id?n:
            {...n,updated_at,version:n.version+1,fields:{...n.fields,project_id:null}})}
      }
      if(row.table==='notes'){
        const current=data.notes.find(n=>n.id===row.id)
        if(current&&current.version!==row.version) return {status:'conflict',row:current}
        if(!current&&row.version) return {status:'missing',row:null}
        if(current) row={...row,fields:{...current.fields,...(patch??{body:row.fields.body})}}
      }
      const list=data[row.table].filter(r=>r.id!==row.id)
      const saved={...row,created_at:row.created_at??new Date().toISOString(),version:row.version+1,updated_at:new Date().toISOString()}
      data={...data,[row.table]:remove?list:[saved,...list]}
      return remove?{status:'deleted',row:null}:{status:'saved',row:saved}
    },
  }
}
export default function OwnerDemo({exit}:{exit:()=>void}) {
  const [repo]=useState(demoRepo)
  const [session]=useState(()=>new AbortController())
  const [minutes,setMinutes]=useState({focus:25,rest:5,version:1})
  const scope="demo:"+import.meta.env.BASE_URL
  const [historyRepo]=useState(()=>sampleFocus(scope))
  const goalKey=scope+':focus-goal'
  const [goal,setGoal]=useState(()=>Number(localStorage.getItem(goalKey))||null)
  return <Workspace historyRepo={historyRepo} scope={scope} settings={{current:minutes,goal,
    saveGoal:async(_,value)=>{
      if(value===null)localStorage.removeItem(goalKey)
      else localStorage.setItem(goalKey,String(value))
      setGoal(value)
      return undefined
    },save:async(_,patch)=>{
    setMinutes(previous=>({...previous,...patch,version:previous.version+1}))
    return undefined
  }}} repo={repo} signal={session.signal} zone={zone} label="本机演示 · 专注历史保留在本机"
    exit={()=>{session.abort();void clearTimer(scope);exit()}}/>
}
