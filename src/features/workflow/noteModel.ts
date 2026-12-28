import {fresh,newTask,type Row} from './model'

export type Note=Row<'notes'>
export const blank=()=>fresh('notes',{body:''})
export const groups=['置顶','今天','昨天','近七天','更早']

// 只在打开时确定标题边界。保留前导空行、缩进、行尾以及正文中的空行。
export function splitNote(text:string) {
  const index=text.search(/\S/)
  const start=index<0?0:Math.max(text.lastIndexOf('\n',index),text.lastIndexOf('\r',index))+1
  const [,title,separator,body]=/^([^\r\n]*)(\r\n?|\n)?([\s\S]*)$/.exec(text.slice(start))!
  return {prefix:text.slice(0,start),title,separator:separator??'',body}
}
export function joinNote({prefix,title,separator,body}:ReturnType<typeof splitNote>) {
  return prefix+title+separator+body
}

const characters=new Intl.Segmenter('zh',{granularity:'grapheme'})
export function noteLength(text:string) {
  let count=0
  for(const {segment} of characters.segment(text)) if(/\S/.test(segment)) count++
  return count
}

export function noteTime(zone:string,instant:string) {
  return new Intl.DateTimeFormat('zh-CN',{timeZone:zone,year:'numeric',month:'long',day:'numeric',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(instant))
}

function byUpdate(a:Note,b:Note) {
  return Date.parse(b.updated_at)-Date.parse(a.updated_at)||a.id.localeCompare(b.id)
}

export function recentNotes(rows:Note[],today:string,zone:string) {
  const latest=rows.slice().sort(byUpdate).slice(0,3)
  return indexNotes(latest,today,zone).sort((a,b)=>byUpdate(a.row,b.row))
}

export function indexNotes(rows:Note[],today:string,zone:string) {
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:zone})
  const time=new Intl.DateTimeFormat('zh-CN',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  const midnight=Date.parse(today)
  return rows.map(row=>{
    const timestamp=Date.parse(row.updated_at)
    const date=day.format(timestamp)
    const age=(midnight-Date.parse(date))/86400000
    const group=row.fields.is_pinned?0:age===0?1:age===1?2:age>=2&&age<=6?3:4
    const [year,month,d]=date.split('-')
    const label=age===0?time.format(timestamp):(today.startsWith(year)?'':year+'年')+(+month)+'月'+(+d)+'日'
    const {title,body}=splitNote(row.fields.body)
    const summary=body.trimStart().split(/[\n\r]/,1)[0].trimEnd()
    return {row,timestamp,group,label,title:title.trim()||'未命名便签',summary}
  }).sort((a,b)=>a.group-b.group || byUpdate(a.row,b.row))
}
export type Preview=ReturnType<typeof indexNotes>[number]
export function normalizeTags(values:string[]) {
  return [...new Set(values.map(v=>v.trim()).filter(Boolean))]
}

export function activeProject(id:string|null|undefined,projects:Row<'projects'>[]) {
  return projects.find(p=>p.id===id&&!p.fields.archived_at)?.id??null
}

export function noteTask(source:string,today:string,project:string|null) {
  const task=newTask(today,project)
  const {title,body}=splitNote(source)
  task.fields.title=title.trim()
  task.fields.note=body||null
  return task
}

export function filterNotes(items:Preview[],query:string,project='',tag='') {
  if(project||tag) items=items.filter(({row:{fields:f}})=>
    (!project||(f.project_id??'none')===project)&&(!tag||f.tags?.includes(tag)))
  const term=query.trim().toLowerCase()
  if(!term) return items
  return items.flatMap(item=>{
    const text=item.row.fields.body
    const hit=text.toLowerCase().indexOf(term)
    if(hit<0) return []
    if(item.title.toLowerCase().includes(term)) return [item]
    const start=Math.max(text.lastIndexOf('\n',hit)+1,hit-8)
    const end=text.indexOf('\n',hit+term.length)
    return [{...item,summary:(start>0&&text[start-1]!=='\n'?'…':'')+text.slice(start,end<0?undefined:end).trim()}]
  })
}
