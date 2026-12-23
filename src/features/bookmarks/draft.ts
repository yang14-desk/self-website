import { parseCatalog, type Bookmark, type Catalog } from '../../../shared/bookmarks'

export type Group='categories'|'bookmarks'
export type Entry=Bookmark|Catalog['categories'][number]
export type Base={catalog:Catalog,blobSha:string,commitSha:string}
export type Draft={
  base:Base,work:Catalog,revision:number,updated:number,stamp?:string,
  sending?:Catalog,target?:Base & {previousCommitSha?:string},conflict?:Base|'pending'
}
export const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)

export function move(data:Catalog,group:Group,index:number,step:number) {
  const copy=structuredClone(data)
  const a=copy[group][index],b=copy[group][index+step]
  if (!a || !b) return data
  const order=a.order
  a.order=b.order
  b.order=order
  return parseCatalog(copy)
}
export function removeEntry(data:Catalog,item:Entry,to?:string):Catalog {
  if ('url' in item) return {...data,bookmarks:data.bookmarks.filter(b=>b.id!==item.id)}
  const used=data.bookmarks.some(b=>b.categoryId===item.id)
  if (used && !data.categories.some(c=>c.id===to && to!==item.id)) throw Error('请先选择要迁入的其他分类。')
  return parseCatalog({...data,categories:data.categories.filter(c=>c.id!==item.id),
    bookmarks:data.bookmarks.map(b=>b.categoryId===item.id?{...b,categoryId:to}:b)})
}
export function saveEntry(data:Catalog,item:Entry) {
  if ('url' in item) {
    const url=URL.parse(item.url)
    const found=url && data.bookmarks.find(b=>b.id!==item.id && URL.parse(b.url)?.href===url.href)
    if (found) throw Error('网址重复，已有条目「'+found.title+'」。')
    return parseCatalog({...data,bookmarks:[...data.bookmarks.filter(b=>b.id!==item.id),item]})
  }
  return parseCatalog({...data,categories:[...data.categories.filter(c=>c.id!==item.id),item]})
}
export function changes(base:Catalog,work:Catalog,group:Group) {
  const before=new Map<string,Entry>(base[group].map(e=>[e.id,e]))
  const after=new Map<string,Entry>(work[group].map(e=>[e.id,e]))
  return {
    added:work[group].filter(e=>!before.has(e.id)),
    changed:work[group].filter(e=>before.has(e.id) && !same(before.get(e.id),e)),
    deleted:base[group].filter(e=>!after.has(e.id)),
  }
}
export const groups:Group[]=['categories','bookmarks']
export function compare(base:Catalog,work:Catalog,latest:Catalog) {
  return groups.flatMap(group=>{
    const index=(data:Catalog)=>new Map<string,Entry>(data[group].map(row=>[row.id,row]))
    const old=index(base),local=index(work),remote=index(latest)
    return Array.from(new Set([...old.keys(),...local.keys(),...remote.keys()]),id=>{
      const before=old.get(id),mine=local.get(id),theirs=remote.get(id)
      const choice=same(mine,before)||same(mine,theirs)?'remote':same(theirs,before)?'local':undefined
      return {group,id,before,mine,theirs,choice}
    })
  })
}

export type Choices=Map<string,'local'|'remote'>
export function merge(rows:ReturnType<typeof compare>,choices:Choices) {
  const merged:{schemaVersion:1,categories:Entry[],bookmarks:Entry[]}={schemaVersion:1,categories:[],bookmarks:[]}
  for (const row of rows) {
    const side=choices.get(row.id)??row.choice
    if (!side) throw Error('请逐项选择冲突版本。')
    const item=side==='local'?row.mine:row.theirs
    if (item) merged[row.group].push(item)
  }
  // 两端新增可能占用同一序号，保留相对先后并在提交前完整预览。
  for (const list of [merged.categories,merged.bookmarks]) {
    list.sort((a,b)=>a.order-b.order)
    let last=0
    for (const [i,item] of list.entries()) {
      last=Math.max(last+1,item.order)
      list[i]={...item,order:last}
    }
  }
  return parseCatalog(merged)
}
