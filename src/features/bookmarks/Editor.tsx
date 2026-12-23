import { useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Pencil, Star, Trash2 } from 'lucide-react'
import type { Catalog } from '../../../shared/bookmarks'
import { DirtyContext } from '../workflow/Draft'
import { move, removeEntry, saveEntry, type Entry, type Group } from './draft'
import type { Drafts } from './useDrafts'

export function Modal({title,close,children}:{title:string,close:()=>void,children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{ ref.current?.showModal() },[])
  return <dialog className="editor manager" ref={ref} aria-label={title}
    onCancel={e=>{e.preventDefault();close()}}>
    <h2>{title}</h2>{children}
  </dialog>
}
function Form({initial,remove,data,close,save}:{
  initial:Entry,remove:boolean,data:Catalog,close:()=>void,save:(data:Catalog)=>void
}) {
  const [entry,update]=useState(initial)
  const [error,warn]=useState('')
  const [to,migrate]=useState('')
  const mark=useContext(DirtyContext)
  useEffect(()=>{
    if (entry===initial) return
    const key=Symbol()
    mark(key,true)
    return ()=>mark(key,false)
  },[entry,mark,initial])
  const count=data.bookmarks.filter(b=>b.categoryId===entry.id).length
  const type='url' in entry?'收藏':'分类'
  const options=data.categories.filter(c=>c.id!==entry.id)
  return <Modal title={(remove?'删除':'编辑')+type} close={close}>
    <form className="edit-fields" onSubmit={event=>{
      event.preventDefault()
      try { save(remove?removeEntry(data,entry,to):saveEntry(data,entry)) }
      catch(err){ warn((err as Error).message) }
    }}>
      {remove?<><p>确定删除「{'url' in entry?entry.title:entry.name}」？</p>
        {!!count && <label>将 {count} 项收藏迁入
          <select value={to} onChange={e=>migrate(e.target.value)} required>
            <option value="">请选择其他分类</option>
            {options.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}
          </select>{!options.length && '请先新建分类。'}</label>}</>:
        'url' in entry?<><label>收藏名称<input autoFocus required value={entry.title} onChange={e=>update({...entry,title:e.target.value})}/></label>
          <label>网址<input required type="url" value={entry.url} onChange={e=>update({...entry,url:e.target.value})}/></label>
          <label>所属分类<select required value={entry.categoryId} onChange={e=>update({...entry,categoryId:e.target.value})}>
            {options.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}
          </select></label>
          <label className="pin"><input type="checkbox" checked={entry.favorite}
            onChange={e=>update({...entry,favorite:e.target.checked})}/>设为常用</label></>:
        <label>分类名称<input required autoFocus value={entry.name} onChange={e=>update({...entry,name:e.target.value})}/></label>}
      {error && <div className="conflict" role="alert">{error}</div>}
      <div className="row actions"><button type="button" onClick={close}>取消</button>
        <button className="primary" disabled={remove && !!count && !to}>{remove?(count?'迁移并删除':'确认删除'):'保存修改'}</button>
      </div>
    </form>
  </Modal>
}

export function Editor({model}:{model:Drafts}) {
  const data=model.draft!.work
  const [group,select]=useState<Group>('bookmarks')
  const [selection,show]=useState<{entry:Entry,remove:boolean}>()
  const list=data[group]
  function add() {
    const base={id:crypto.randomUUID(),order:(list.at(-1)?.order??0)+1}
    const entry=group==='categories'?{...base,name:''}:
      {...base,title:'',url:'',categoryId:data.categories[0].id,favorite:false}
    show({entry,remove:false})
  }
  return <fieldset disabled={model.busy || !!model.draft?.sending} className="catalog-edit">
    <div className="row">
      <div className="row">
        <button aria-pressed={group==='bookmarks'} onClick={()=>select('bookmarks')}>收藏条目</button>
        <button aria-pressed={group==='categories'} onClick={()=>select('categories')}>管理分类</button>
      </div>
      <button className="primary" disabled={group==='bookmarks' && !data.categories.length}
        onClick={add}>{group==='bookmarks'?'新增收藏':'新建分类'}</button>
    </div>
    {list.map((entry,index)=>{
      const name='url' in entry?entry.title:entry.name
      return <div key={entry.id} className="entry">
        <div><strong>{name}</strong>
          <div className="detail">{'url' in entry?
            data.categories.find(c=>c.id===entry.categoryId)?.name+' · '+entry.url:
            data.bookmarks.filter(b=>b.categoryId===entry.id).length+' 项收藏'}</div></div>
        <div>
          {'url' in entry && <button aria-label={'常用 '+name} aria-pressed={entry.favorite}
            onClick={()=>void model.edit(saveEntry(data,{...entry,favorite:!entry.favorite}))}><Star size={17} fill={entry.favorite?'currentColor':'none'}/></button>}
          <button aria-label={'上移 '+name} disabled={!index} onClick={()=>void model.edit(move(data,group,index,-1))}><ArrowUp size={17}/></button>
          <button aria-label={'下移 '+name} disabled={index===list.length-1} onClick={()=>void model.edit(move(data,group,index,1))}><ArrowDown size={17}/></button>
          <button aria-label={'编辑 '+name} onClick={()=>show({entry,remove:false})}><Pencil size={17}/></button>
          <button aria-label={'删除 '+name} onClick={()=>show({entry,remove:true})}><Trash2 size={17}/></button>
        </div>
      </div>
    })}
    {selection && <Form initial={selection.entry} data={data} remove={selection.remove}
      close={()=>show(undefined)} save={work=>{show(undefined);void model.edit(work)}}/>}
  </fieldset>
}
