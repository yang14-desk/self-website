import {Clock3,Plus} from 'lucide-react'
import {BoardGroup,BoardLayout,BoardPanel,useBoardPanel} from './BoardLayout'
import type {Session} from './board'
import {countdown,deadlines,fresh,type Row} from './model'
import type {Workflow} from './useWorkflow'

type Due=Row<'tasks'|'events'>
type Props={flow:Workflow,session:Session,open:(row:Due,immediate?:boolean)=>void}

export function DeadlineBoard({flow,session,open}:Props){
  const {data,today}=flow
  const panel=useBoardPanel(session,'deadlines')
  const groups:Record<string,Due[]>={'已逾期':[],'今天截止':[],'未来截止':[],'已处理':[]}
  for(const row of deadlines(data)){
    const date=row.fields.due_on!
    if(panel.matches(row.fields.title))groups[date<today?'已逾期':date===today?'今天截止':'未来截止'].push(row)
  }
  groups['已处理']=data.events.filter(e=>e.fields.resolved_at&&panel.matches(e.fields.title))
  function item(row:Due){
    const date=row.fields.due_on!
    const event=row.table==='events'
    const handled=event&&row.fields.resolved_at
    return <div className="deadline" key={row.table+row.id}>
      <Clock3/>
      <button className="record-title" onClick={()=>open(row)}>
        <span>{row.fields.title}</span>
        <span className="detail"><b className={event?'event':''}>{event?'事件':'任务'}</b>{date}</span>
      </button>
      {!handled&&<time dateTime={date} className={date<today?'late':date===today?'due-now':''}>{countdown(date,today)}</time>}
      <div className="event-action">{event&&<button className="link"
        onClick={()=>open({...row,fields:{...row.fields,resolved_at:handled?null:new Date().toISOString()}},true)}>
        {handled?'恢复':'处理'}
      </button>}</div>
    </div>
  }
  return <BoardLayout flow={flow} view="#/deadlines" search={{...panel,placeholder:'搜索任务或事件标题'}}>
    <BoardPanel name="截止日期">
      <div className="row board-tools"><h2>截止安排</h2>
        <button className="primary" onClick={()=>open(fresh('events',{title:'',due_on:today,resolved_at:null}))}>
          <Plus size={16}/>新建事件
        </button>
      </div>
      {Object.entries(groups).map(([name,rows])=>rows.length>0&&
        <BoardGroup key={name} {...panel.group(name)} count={rows.length}>{rows.map(item)}</BoardGroup>)}
      {Object.values(groups).every(rows=>!rows.length)&&panel.empty('暂无临近的截止日期')}
    </BoardPanel>
  </BoardLayout>
}
