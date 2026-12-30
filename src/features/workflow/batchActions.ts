import {priorities,type Task} from './model'
import {following,problem,restorable,type Action} from './repeat'
import type {Workflow} from './useWorkflow'

export type BatchAction={kind:'complete'|'restore'|'delete'} |
  {kind:'priority',value:Task['fields']['priority']} | {kind:'plan',value:string|null}
type Change={row:Task,action?:Action}

// 确认文案和提交共用同一份快照。新生成的后续任务不加入本次操作。
export function planBatch(tasks:Task[],op:BatchAction,flow:Pick<Workflow,'data'|'today'>) {
  const changes:Change[]=[]
  const notes:string[]=[]
  const remove=op.kind==='delete'
  const label=op.kind==='priority'?'设为'+priorities[op.value]+'优先级':
    op.kind==='plan'?(op.value?'计划日改为 '+op.value:'清空计划日'):
    op.kind==='complete'?'标记完成':remove?'删除':'恢复待办'
  let early=0,late=0,repeat=0,withdraw=0,detach=0,readonly=0,invalid=0,missed=0
  const now=new Date().toISOString()
  for(const task of tasks){
    const f=task.fields
    let action:Action|undefined
    let fields=f
    if(remove){
      if(f.series_id){
        action='delete'
        if(!f.completed_at) repeat++
      }
    }else if(op.kind==='complete'){
      if(f.completed_at) continue
      if(f.steps?.some(step=>!step.completed_at)) early++
      if(f.series_id){
        action='complete'
        repeat++
        if(following(f,flow.today)!==following(f,'1000-01-01')) missed++
      }
      fields={...f,completed_at:now}
    }else if(op.kind==='restore'){
      if(!f.completed_at) continue
      if(f.series_id){
        if(restorable(task,flow.data.tasks)){action='restore';withdraw++}
        else {action='detach';detach++}
      }
      fields={...f,completed_at:null}
    }else{
      if(f.series_id&&f.completed_at){readonly++;continue}
      if(op.kind==='priority'){
        if(f.priority===op.value) continue
        fields={...f,priority:op.value}
      }else if(op.kind==='plan'){
        if(f.planned_on===op.value) continue
        fields={...f,planned_on:op.value}
        if(f.series_id&&problem(fields)){invalid++;continue}
        if(op.value&&f.due_on&&op.value>f.due_on) late++
      }
      if(f.series_id){action='one';repeat++}
    }
    if(!remove&&!action&&f.steps) action='plain'
    changes.push({row:{...task,fields},action})
  }
  const skipped=tasks.length-changes.length
  if(skipped) notes.push('跳过 '+skipped+' 项（'+[
    readonly&&'重复任务历史只读 '+readonly+' 项',
    invalid&&'重复任务日期无效 '+invalid+' 项',
    skipped>readonly+invalid&&'无需修改 '+(skipped-readonly-invalid)+' 项'
  ].filter(Boolean).join('，')+'）。')
  if(early) notes.push(early+' 项仍有未完成步骤，保留步骤勾选状态。')
  if(late) notes.push(late+' 项的计划日晚于截止日，截止日保持不变。')
  if(repeat) notes.push(remove?'将停止 '+repeat+' 项重复任务，未选中的历史记录保留。':
    op.kind==='complete'?repeat+' 项重复任务会按规则推进。':repeat+' 项重复任务仅修改本次。')
  if(missed) notes.push(missed+' 项会跳过漏期。')
  if(withdraw) notes.push('将撤回 '+withdraw+' 项尚未修改的下一次任务。')
  if(detach) notes.push(detach+' 项恢复为独立待办，后续安排不变。')
  if(remove&&changes.length) notes.push('删除后无法撤销。')
  const question=changes.length?'确认对 '+changes.length+' 项任务执行「'+label+'」？':'没有可修改的任务。'
  return {changes,remove,label,message:[question,...notes].join('\n')}
}

export async function runBatch(plan:ReturnType<typeof planBatch>,flow:Workflow,progress:(n:number)=>void){
  const done=new Set<string>()
  let issue=''
  for(const {row,action} of plan.changes){
    if(flow.session.aborted) break
    try {
      const result=await flow.save(row,plan.remove,action?{action,token:crypto.randomUUID()}:undefined)
      if(result.status!==(plan.remove?'deleted':'saved')){
        issue='任务已变更或被删除，请核对后重新勾选。'
        break
      }
    }catch{
      issue='写入未确认，请刷新核对后再操作。'
      void flow.refresh()
      break
    }
    done.add(row.id)
    progress(done.size)
  }
  return {done,issue}
}
