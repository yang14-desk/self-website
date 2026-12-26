import { favorites } from './filter'
import { parseCatalog, type Bookmark, type Catalog } from '../../../shared/bookmarks'

export type Group='categories'|'bookmarks'
export type Entry=Bookmark|Catalog['categories'][number]
export type Base={catalog:Catalog,blobSha:string,commitSha:string}
export type Draft={
  base:Base,work:Catalog,revision:number,updated:number,stamp?:string,
  sending?:Catalog,target?:Base & {previousCommitSha?:string},conflict?:Base|'pending'
}
export const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)

export type Scope=Group|'favorites'|{categoryId:string}
export type Positions={group:Group,orders:Map<string,number>}

export function inScope(data:Catalog,scope:Scope):Entry[] {
  if (scope==='categories') return data.categories
  if (scope==='bookmarks') return data.bookmarks
  return data.bookmarks.filter(b=>scope==='favorites'?b.favorite:b.categoryId===scope.categoryId)
}

export function applyPositions(data:Catalog,{group,orders}:Positions) {
  return parseCatalog({...data,[group]:data[group].map(item=>
    orders.has(item.id)?{...item,order:orders.get(item.id)}:item)})
}

// before 是移除源行后的下一个 ID，null 表示追加。只分配当前范围已占用的序号。
export function insert(data:Catalog,scope:Scope,id:string,before:string|null) {
  const list=inScope(data,scope)
  const from=list.findIndex(item=>item.id===id)
  if (from<0) return
  const sequence=list.slice()
  const [source]=sequence.splice(from,1)
  const to=before===null?sequence.length:sequence.findIndex(item=>item.id===before)
  if (to<0 || to===from) return
  sequence.splice(to,0,source)
  const group:Group=scope==='categories'?'categories':'bookmarks'
  const orders=new Map<string,number>()
  const undo:Positions={group,orders:new Map()}
  sequence.forEach((item,i)=>{
    if (item.order===list[i].order) return
    orders.set(item.id,list[i].order)
    undo.orders.set(item.id,item.order)
  })
  return {work:applyPositions(data,{group,orders}),undo}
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
export const entryName=(item:Entry)=>'title' in item?item.title:item.name

export function favoriteChanges(base:Catalog,work:Catalog) {
  const old=favorites(base.bookmarks),next=favorites(work.bookmarks)
  const difference=(a:typeof old,b:typeof old)=>a.filter(x=>!b.some(y=>y.id===x.id)).map(entryName).join('、')
  const added=difference(next,old),removed=difference(old,next)
  if (added || removed) return [added && added+' 进入常用前 8 项',removed && removed+' 移出前 8 项'].filter(Boolean).join('，')
  return same(old.map(b=>b.id),next.map(b=>b.id))?'':'常用前 8 项顺序已调整'
}

export function changes(base:Catalog,work:Catalog,group:Group) {
  const before=new Map<string,Entry>(base[group].map(e=>[e.id,e]))
  const after=new Map<string,Entry>(work[group].map(e=>[e.id,e]))
  const common=base[group].filter(e=>after.has(e.id)).map(e=>e.id)
  const sequence=work[group].filter(e=>before.has(e.id)).map(e=>e.id)
  const content=({order,...rest}:Entry)=>rest
  const modified=work[group].filter(e=>before.has(e.id) && !same(before.get(e.id),e))
  return {
    reordered:!same(common,sequence),
    contentCount:modified.filter(e=>!same(content(before.get(e.id)!),content(e))).length,
    added:work[group].filter(e=>!before.has(e.id)),
    changed:modified,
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
