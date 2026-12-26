import { useContext, useLayoutEffect, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, GripVertical, Undo2, Pencil, Star, Trash2 } from 'lucide-react'
import type { Catalog } from '../../../shared/bookmarks'
import { DirtyContext } from '../workflow/Draft'
import { entryName, favoriteChanges, inScope, insert, removeEntry, saveEntry, type Entry, type Scope } from './draft'
import { favorites } from './filter'
import { SiteIcon } from './SiteIcon'
import { bookmarkLogo } from './bookmarkLogo'
import { useSortDrag } from './useSortDrag'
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

function Preview({data}:{data:Catalog}) {
  const pinned=favorites(data.bookmarks)
  return <div className="sort-preview">
    <h3>草稿预览</h3>
    <p>常用网站 · 按收藏顺序展示前 8 项</p>
    <ol>{pinned.map(b=><li key={b.id} title={b.title}>
      <SiteIcon host={new URL(b.url).hostname} title={b.title} logo={bookmarkLogo(new URL(b.url))}/>
      <span className="truncate">{b.title}</span>
    </li>)}</ol>
    {!pinned.length && <small>暂未设置常用网站</small>}
    <p>分类顺序</p>
    <div>{data.categories.map(c=>c.name).join(' / ') || '暂无分类'}</div>
    <p>首页收藏 · 前 6 项</p>
    <div>{data.bookmarks.slice(0,6).map(entryName).join(' / ') || '暂无收藏'}</div>
  </div>
}

export function Editor({model}:{model:Drafts}) {
  const draft=model.draft!
  const data=draft.work
  const [scope,select]=useState<Scope>('bookmarks')
  const [selection,show]=useState<{entry:Entry,remove:boolean}>()
  const [feedback,notify]=useState<{revision:number,text:string}>()
  const notice=feedback?.revision===draft.revision?feedback.text:''
  const focus=useRef<HTMLButtonElement|null>(null)
  const group=scope==='categories'?'categories':'bookmarks'
  const category=typeof scope==='object'?data.categories.find(c=>c.id===scope.categoryId):undefined
  const label=category?.name??(scope==='categories'?'分类导航':scope==='favorites'?'常用网站':'全部收藏')
  const list=inScope(data,scope)
  const disabled=model.busy || !!draft.sending || !!model.warning || !!model.latest || !!selection || list.length<2
  const drag=useSortDrag(draft,scope,disabled,(from,to)=>void sort(from,to))
  const {marker}=drag

  useEffect(()=>{
    if (!notice) return
    const timer=setTimeout(()=>notify(undefined),4500)
    return ()=>clearTimeout(timer)
  },[notice])
  useLayoutEffect(()=>{
    if (!model.busy && focus.current) {
      focus.current.focus({preventScroll:true})
      focus.current.scrollIntoView({block:'nearest'})
      focus.current=null
    }
  },[model.busy,notice])
  function add() {
    const base={id:crypto.randomUUID(),order:(data[group].at(-1)?.order??0)+1}
    const entry=group==='categories'?{...base,name:''}:
      {...base,title:'',url:'',categoryId:category?.id??data.categories[0].id,favorite:scope==='favorites'}
    show({entry,remove:false})
  }
  async function sort(from:number,to:number) {
    if (disabled || !list[from] || !list[to] || from===to) return
    const source=list[from]
    const next=list[to>from?to+1:to]
    const result=insert(data,scope,source.id,next?.id??null)
    if (!result) return
    focus.current=drag.list.current!.children[from].querySelector('.sort-handle')
    if (!await model.edit(result.work,draft.base,result.undo)) return
    const impact=favoriteChanges(data,result.work)
    notify({revision:draft.revision+1,text:entryName(source)+'已移至'+label+'第 '+(to+1)+' 位 · 仅存于本机'+(impact?'。'+impact:'')})
  }
  return <fieldset disabled={model.busy || !!draft.sending} className="catalog-edit">
    <div className="sort-main">
      <div className="row sort-toolbar">
        <div className="sort-tabs">
          <button aria-pressed={scope!=='favorites' && group==='bookmarks'} onClick={()=>select('bookmarks')}>收藏条目</button>
          <button aria-pressed={scope==='favorites'} onClick={()=>select('favorites')}>常用网站</button>
          <button aria-pressed={group==='categories'} onClick={()=>select('categories')}>管理分类</button>
        </div>
        {group==='bookmarks' && scope!=='favorites' && <select aria-label="排序分类" value={category?.id??''}
          onChange={e=>select(e.target.value?{categoryId:e.target.value}:'bookmarks')}>
          <option value="">全部分类</option>
          {data.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
        </select>}
        <button className="primary" disabled={group==='bookmarks' && !data.categories.length}
          onClick={add}>{group==='bookmarks'?'新增收藏':'新建分类'}</button>
      </div>
      <div className="row sort-help">
        <span>{scope==='favorites'?'只调整星标位置，前 8 项显示在常用区。':category?'只调整该分类的位置，其他分类保持原位。':'拖动六点手柄，或在手柄上按 Alt + ↑ / ↓。'}Esc 取消拖动。</span>
        <button disabled={!model.canUndo} onClick={async()=>{
          if (await model.undoSort()) notify({revision:draft.revision+1,text:'已撤销上次排序'})
        }}><Undo2 size={15}/>撤销上次排序</button>
      </div>
      <div ref={drag.list} className="sort-list">
        {list.map((entry,index)=>{
          const name=entryName(entry)
          const url='url' in entry?new URL(entry.url):undefined
          return <div key={entry.id} className="entry" data-moving={marker?.id===entry.id}
            data-gap={marker?.gap===index?'before':marker?.gap===list.length && index===list.length-1?'after':undefined}>
            <button className="sort-handle" aria-label={'拖动 '+name+'，第 '+(index+1)+' 位，共 '+list.length+' 项'}
              aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" title="拖动排序或按 Alt + ↑ / ↓" disabled={disabled}
              onPointerDown={e=>drag.start(e,entry,index)}
              onKeyDown={e=>{
                if (!e.altKey || !['ArrowUp','ArrowDown'].includes(e.key)) return
                e.preventDefault()
                void sort(index,index+(e.key==='ArrowUp'?-1:1))
              }}><GripVertical size={18}/></button>
            <div className="sort-title">
              {url && <SiteIcon key={url.href} title={name} host={url.hostname} logo={bookmarkLogo(url)}/>}
              <div className="min-w-0">
                <strong>{name}</strong>
                {scope==='favorites' && <small>{index<8?'展示 '+(index+1):'第 '+(index+1)+' 位 · 未展示'}</small>}
                <div className="detail">{'url' in entry?
                  data.categories.find(c=>c.id===entry.categoryId)?.name+' · '+entry.url:
                  data.bookmarks.filter(b=>b.categoryId===entry.id).length+' 项收藏'}</div>
              </div>
            </div>
            <div className="sort-actions">
              {'url' in entry && <button aria-label={'常用 '+name} aria-pressed={entry.favorite}
                onClick={()=>void model.edit(saveEntry(data,{...entry,favorite:!entry.favorite}))}><Star size={17} fill={entry.favorite?'currentColor':'none'}/></button>}
              <button aria-label={'上移 '+name} disabled={disabled || !index} onClick={()=>void sort(index,index-1)}><ArrowUp size={17}/></button>
              <button aria-label={'下移 '+name} disabled={disabled || index===list.length-1} onClick={()=>void sort(index,index+1)}><ArrowDown size={17}/></button>
              <button aria-label={'编辑 '+name} onClick={()=>show({entry,remove:false})}><Pencil size={17}/></button>
              <button aria-label={'删除 '+name} onClick={()=>show({entry,remove:true})}><Trash2 size={17}/></button>
            </div>
          </div>
        })}
      </div>
      {!list.length && <p>{scope==='favorites'?'暂无常用网站，可在收藏条目中点亮星标。':group==='categories'?'暂无分类':'暂无收藏'}</p>}
    </div>
    <Preview data={data}/>
    {marker && <div className="sort-float" aria-hidden style={{
      left:Math.max(8,Math.min(innerWidth-276,marker.x+16)),top:marker.y>78?marker.y-65:marker.y+20}}>
      <span className="truncate">{marker.name}</span>{marker.rank===undefined?'松开取消':'第 '+(marker.rank+1)+' 位'}
    </div>}
    <div className="sort-notice" role="status">{!model.warning && notice}</div>
    {selection && <Form initial={selection.entry} data={data} remove={selection.remove}
      close={()=>show(undefined)} save={work=>{show(undefined);void model.edit(work)}}/>}
  </fieldset>
}
