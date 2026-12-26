import {following,restorable,type Action} from './repeat'
import type {Task} from './model'
import type {Workflow} from './useWorkflow'

export function toggleTask(t:Task,flow:Workflow,open:(row:Task,immediate:boolean,action?:Action)=>void) {
  const f=t.fields
  const left=f.steps?.filter(s=>!s.completed_at).length
  if(!f.completed_at&&left&&!confirm('还有 '+left+' 个步骤未完成。保留当前勾选状态，提前完成主任务？')) return
  let action:Action|undefined
  if(f.series_id&&f.completed_at) {
    action=restorable(t,flow.data.tasks)?'restore':'detach'
    if(!confirm(action==='restore'?'恢复本次，并撤回尚未修改的下一次任务？':'后续安排已变化或结束。恢复为独立待办，保留现有安排？')) return
  } else if(f.repeat_rule) {
    action='complete'
    const next=following(f,flow.today)
    if(next!==following(f,'1000-01-01')&&!confirm('已错过部分日期，将跳过漏期。'+(next?'下次为 '+next:'本次完成后结束。'))) return
  }
  open({...t,fields:{...f,completed_at:f.completed_at?null:new Date().toISOString()}},true,action)
}
