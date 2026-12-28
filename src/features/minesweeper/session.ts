import { DIFFICULTIES, type Difficulty } from './upstream/engine/game'

export function playClock(now=()=>performance.now()) {
  let total=0, since:number|undefined
  return {
    setActive(active:boolean) {
      if(active && since===undefined) since=now()
      if(!active && since!==undefined) {
        total+=now()-since
        since=undefined
      }
    },
    read:()=>total+(since===undefined ? 0 : now()-since),
  }
}

export type Role='owner'|'guest'

export function scoreBook(role:Role,storage=()=>window.localStorage) {
  const fallback=new Map<string,number>()
  function key(d:Difficulty) {
    if(DIFFICULTIES.includes(d)) return 'minesweeper:'+import.meta.env.BASE_URL+':v1:'+role+':'+d.name
  }
  function best(d:Difficulty,seconds?:number) {
    const id=key(d)
    if(!id) return {value:undefined,temporary:false}
    let value=fallback.get(id)
    if(seconds!==undefined) value=Math.min(seconds,value??Infinity)
    try {
      const store=storage()
      const raw=store.getItem(id)
      if(raw!==null) {
        if(!/^[1-9]\d{0,2}$/.test(raw)) throw Error('成绩无效')
        value=Math.min(Number(raw),value??Infinity)
      }
      if(value!==undefined && raw!==String(value)) store.setItem(id,String(value))
      fallback.delete(id)
      return {value,temporary:false}
    } catch {
      if(value!==undefined) fallback.set(id,value)
      return {value,temporary:true}
    }
  }
  return {key,best}
}
