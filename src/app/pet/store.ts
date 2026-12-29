import type { Profile } from './model'

export type RecordData = {revision:number, profile:Profile}
export class Outdated extends Error {}

// 本机演示专用数据库。素材文件与设置一次提交，避免部分写入或覆盖其他标签页的更改。
export function petStore(key:string, update?:RecordData):Promise<RecordData|undefined> {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('workbench-pet',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('profiles')
    request.onerror=()=>reject(request.error)
    request.onsuccess=()=>{
      const db=request.result
      const tx=db.transaction('profiles','readwrite')
      db.close()
      const table=tx.objectStore('profiles')
      const read=table.get(key)
      let result:RecordData|undefined
      tx.onabort=()=>reject(tx.error)
      tx.oncomplete=()=>resolve(result)
      read.onsuccess=()=>{
        result=read.result
        if(!update) {
          // 旧版的素材来源选项已取消。仅清除该字段，保留文件、偏好和版本号。
          if(result && 'classic' in result.profile) {
            delete result.profile.classic
            table.put(result,key)
          }
          return
        }
        if ((result?.revision??0)!==update.revision) {
          reject(new Outdated())
          tx.abort()
          return
        }
        result={profile:update.profile,revision:update.revision+1}
        try { table.put(result,key) }
        catch(error){reject(error);tx.abort()}
      }
    }
  })
}
