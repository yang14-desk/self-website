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
    return task
  })
  let data:Snapshot={...empty,tasks}
  return {
    async load(){return data},
    async write(row,remove){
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
  const scope="demo:"+import.meta.env.BASE_URL
  return <Workspace scope={scope} minutes={{focus:25,rest:5}} repo={repo} signal={session.signal} zone={zone} label="本机演示 · 私人记录刷新重置"
    exit={()=>{session.abort();void clearTimer(scope);exit()}}/>
}
