import {weekday} from '../features/workflow/calendar'
import {following,occurrence,restorable,template,base} from '../features/workflow/repeat'
import { clearTimer } from './device'
import { useState } from 'react'
import Workspace from './Workspace'
import { empty, newTask, workDay, type Snapshot } from '../features/workflow/model'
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
  let data:Snapshot={...empty,tasks}
  return {
    async load(){return data},
    async write(row,remove,_signal,command){
      if(row.table==='tasks'&&command){
        const {action}=command
        const original=data.tasks.find(t=>t.id===row.id)
        if(original&&original.version!==row.version) return {status:'conflict',row:original}
        const f=original?.fields??row.fields
        const saved={...row,fields:{...row.fields},version:row.version+1,updated_at:new Date().toISOString()}
        let added,removed:string|undefined
        if(action==='delete'||action==='skip') removed=row.id
        if(action==='save') {
          saved.fields.series_id=f.series_id??crypto.randomUUID()
          saved.fields.occurrence_on=base(saved.fields)
          saved.fields.carry=null
        } else if(action==='one') {
          saved.fields.carry=f.carry??template(f)
          saved.fields.repeat_rule=f.repeat_rule
          saved.fields.occurrence_on=f.occurrence_on
        } else if(action==='skip'||action==='complete'){
          saved.fields={...f,completed_at:saved.updated_at}
          const next=following(f,workDay(zone))
          if(next) {
            added={...newTask(next),version:1,updated_at:saved.updated_at,fields:{...occurrence(f,next),previous_id:row.id}}
          }
        } else if(action==='restore') {
          const child=restorable(saved,data.tasks)
          if(!child&&original) return {status:'conflict',row:original}
          removed=child?.id
          saved.fields.completed_at=null
        } else if(action==='detach'||action==='stop') {
          saved.fields={...template(saved.fields),completed_at:null}
        }
        const tasks=data.tasks.filter(t=>t.id!==row.id&&t.id!==removed)
        if(removed!==row.id) tasks.unshift(saved)
        if(added) tasks.unshift(added)
        data={...data,tasks}
        return removed===row.id?{status:'deleted',row:null,added,removed}:{status:'saved',row:saved,added,removed}
      }
      const list=data[row.table].filter(r=>r.id!==row.id)
      const saved={...row,version:row.version+1,updated_at:new Date().toISOString()}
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
  return <Workspace scope={scope} settings={{current:minutes,save:async(_,patch)=>{
    setMinutes(previous=>({...previous,...patch,version:previous.version+1}))
    return undefined
  }}} repo={repo} signal={session.signal} zone={zone} label="本机演示 · 私人记录刷新重置"
    exit={()=>{session.abort();void clearTimer(scope);exit()}}/>
}
