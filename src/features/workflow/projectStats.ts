import {taskLists,type Snapshot,type Task} from './model'

export function projectSummaries(data:Snapshot,today:string,zone:string) {
  const groups=new Map<string,Task[]>()
  for(const task of data.tasks) {
    const id=task.fields.project_id
    if(!id) continue
    if(!groups.has(id)) groups.set(id,[])
    groups.get(id)!.push(task)
  }
  return data.projects.map(project=>{
    const rows=groups.get(project.id)??[]
    const {active,current,done}=taskLists(rows,today,zone)
    active.sort((a,b)=>(a.fields.due_on??'9999-99-99').localeCompare(b.fields.due_on??'9999-99-99'))
    const deadlines=active.flatMap(t=>t.fields.due_on?[t.fields.due_on]:[])
    return {project,active,done,total:rows.length,today:current.length,
      late:deadlines.filter(d=>d<today).length,nearest:deadlines[0],
      percent:rows.length?Math.round(100*done.length/rows.length):null}
  }).sort((a,b)=>Number(!!a.project.fields.archived_at)-Number(!!b.project.fields.archived_at))
}
