import {moveDays} from '../workflow/calendar'

export type Span=[number,number]
export type Entry={
  id:string, mode:'pomodoro'|'free', planned:number, spans:Span[], reason:'complete'|'early'|'manual'
}
export type History={since:number,rows:Entry[]}
export type Detail={entry:Entry,ms:number,count:number,overlap:boolean}
export type Day={ms:number,count:number,details:Detail[]}
export const total=(spans:Span[])=>spans.reduce((n,[a,b])=>n+b-a,0)
export const credited=(entry:Entry)=>Number(entry.reason==='complete'||(entry.mode==='free'&&total(entry.spans)>=300000))
export const first=(entry:Entry)=>entry.spans[0][0]
export const last=(entry:Entry)=>entry.spans.at(-1)![1]
export const emptyDay=():Day=>({ms:0,count:0,details:[]})
export function streak(days:Map<string,Day>,today:string){
  const qualifies=(d:string)=>(days.get(d)?.ms??0)>=300000
  let date=qualifies(today)?today:moveDays(today,-1)
  let n=0
  while(qualifies(date)){
    n++
    const prior=moveDays(date,-1)
    if(prior===date)break
    date=prior
  }
  return n
}

// 按账号时区定位日界，不假设每个自然日都是 24 小时。
export function dayWindow(today:string,zone:string){
  const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'})
  function start(date:string){
    const utc=Date.parse(date)
    let lo=utc-86400000,hi=utc+86400000
    while(hi-lo>1){
      const mid=Math.floor((lo+hi)/2)
      if(fmt.format(mid)<date)lo=mid
      else hi=mid
    }
    return hi
  }
  return {fromMs:start(today),untilMs:start(moveDays(today,1))}
}
export function level(value:number,byCount:boolean){
  return (byCount?[1,2,4,6]:[1,1800000,3600000,7200000]).filter(n=>value>=n).length
}
export function duration(ms:number,seconds=false){
  if(ms>0&&ms<1000)return '不足 1 秒'
  if(ms>0&&ms<60000&&!seconds)return '不足 1 分钟'
  const h=Math.floor(ms/3600000),m=Math.floor(ms/60000)%60,s=Math.floor(ms/1000)%60
  return [h?h+' 小时':'',m?m+' 分钟':'',seconds&&s?s+' 秒':''].filter(Boolean).join(' ')||'0 分钟'
}

// 找到工作时区的下一次日期变化，兼容夏令时和非整点时差。
export function aggregate(rows:Entry[],zone:string){
  const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'})
  const dayOf=(t:number)=>fmt.format(t)
  const days=new Map<string,Day>()
  const parts=new Map<string,{span:Span,detail:Detail}[]>()
  for(const entry of [...rows].sort((a,b)=>first(a)-first(b))){
    const details=new Map<string,Detail>()
    function detail(key:string){
      let d=details.get(key)
      if(!d){
        d={entry,ms:0,count:0,overlap:false}
        details.set(key,d)
        if(!days.has(key))days.set(key,emptyDay())
        days.get(key)!.details.push(d)
      }
      return d
    }
    for(const [start,end] of entry.spans){
      let a=start
      while(a<end){
        const key=dayOf(a)
        let b=end
        if(dayOf(end-1)!==key){
          let lo=a,hi=end-1
          while(hi-lo>1){
            const mid=lo+Math.floor((hi-lo)/2)
            if(dayOf(mid)===key)lo=mid
            else hi=mid
          }
          b=hi
        }
        const item=detail(key)
        item.ms+=b-a
        if(!parts.has(key))parts.set(key,[])
        parts.get(key)!.push({span:[a,b],detail:item})
        a=b
      }
    }
    if(credited(entry)){
      const endDay=dayOf(last(entry))
      detail(endDay).count=1
      days.get(endDay)!.count++
    }
  }
  for(const [key,pieces] of parts){
    let right=-Infinity,previous:Detail|undefined
    for(const {span:[a,b],detail} of pieces.sort((a,b)=>a.span[0]-b.span[0])){
      if(a<right&&previous){detail.overlap=true;previous.overlap=true}
      days.get(key)!.ms+=Math.max(0,b-Math.max(right,a))
      if(b>right){right=b;previous=detail}
    }
  }
  return days
}
