type Store='timers'|'drafts'

// 在同一个读写事务内读取旧值、比较并写入，跨标签提交串行化。仅在事务提交后返回。
export function updateLocal<T>(store:Store,key:string,change:(value:T|undefined)=>T|undefined,signal?:AbortSignal) {
  return new Promise<T|undefined>((resolve,reject)=>{
    const open=indexedDB.open('workbench-device',1)
    open.onupgradeneeded=()=>{
      open.result.createObjectStore('timers')
      open.result.createObjectStore('drafts')
    }
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result
      const tx=db.transaction(store,'readwrite')
      db.close()
      const table=tx.objectStore(store)
      let next:T|undefined
      const read=table.get(key)
      read.onsuccess=()=>{
        try {
          signal?.throwIfAborted()
          next=change(read.result)
          if (next===read.result) return
          if (next===undefined) table.delete(key)
          else table.put(next,key)
        } catch (err) { tx.abort(); reject(err) }
      }
      tx.onabort=()=>reject(tx.error)
      tx.oncomplete=()=>resolve(next)
    }
  })
}

export function clearTimer(key:string) {
  return updateLocal('timers',key,()=>undefined).catch(()=>undefined)
}
