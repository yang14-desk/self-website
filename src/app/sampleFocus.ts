import {updateLocal} from './device'
import type {Entry,History} from '../features/focus/history'
import type {FocusRepo} from '../features/focus/repository'
import {workDay} from '../features/workflow/model'

// 仅在本地站主演示入口加载。固定样例按工作日生成，与真实登录的存储键隔离。
function seed():History{
  const rows:Entry[]=[]
  const now=Date.now(),midnight=Date.parse(workDay('Asia/Shanghai')+'T00:00:00+08:00')
  const since=midnight-390*86400000
  for(let i=390;i>=0;i--){
    const day=midnight-i*86400000
    const n=i===0?4:(i*173%31)%7
    for(let j=0;j<n;j++){
      const a=day+([8,9,10,14,16,19][j]*60+10)*60000
      const free=j===2,early=j===3&&i%3===0
      const mins=early?12:free?35:i%4===1?50:25
      const b=a+mins*60000
      if(b>now)continue
      rows.push({id:'sample-'+day+'-'+j,mode:free?'free':'pomodoro',planned:free?0:early?1500000:b-a,
        spans:[[a,b]],reason:early?'early':free?'manual':'complete'})
    }
  }
  return {since,rows}
}
type Sample=History&{removed?:string[]}
export function sampleFocus(scope:string):FocusRepo{
  const change=(signal:AbortSignal,fn:(h:Sample)=>Sample)=>updateLocal<Sample>('timers',scope+':focus-demo',current=>fn(current??seed()),signal)
  return {
    demo:true,
    async load(signal,range){
      const book=(await change(signal,h=>h))!
      return !range?book:{...book,rows:book.rows.filter(r=>r.spans.at(-1)![1]>=range.fromMs&&r.spans[0][0]<range.untilMs)}
    },
    async save(row,signal){await change(signal,h=>h.removed?.includes(row.id)||h.rows.some(r=>r.id===row.id)?h:{...h,rows:[...h.rows,row]})},
    async remove(id,signal){await change(signal,h=>({...h,removed:[...h.removed??[],id],rows:h.rows.filter(r=>r.id!==id)}))}
  }
}
