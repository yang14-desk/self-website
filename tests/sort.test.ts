import {expect,it} from 'vitest'
import {parseCatalog} from '../shared/bookmarks'
import {applyPositions,inScope,insert} from '../src/features/bookmarks/draft'
import {favorites} from '../src/features/bookmarks/filter'

function catalog(count=65,stars=9) {
  return parseCatalog({
    schemaVersion:1,categories:[{id:'x',name:'甲',order:4},{id:'y',name:'乙',order:13}],
    bookmarks:Array.from({length:count},(_,i)=>({
      id:String(i),title:'条目'+i,url:'https://example.org/'+i,order:4+9*i,
      categoryId:i%2?'y':'x',favorite:i%2===0 && i<stars*2,
    })),
  })
}
const ids=(rows:{id:string}[])=>rows.map(r=>r.id)

it('长距离插入、首尾往返和撤销不修改原数据或其他字段',()=>{
  const data=catalog()
  const moved=insert(data,'bookmarks','0','3')!
  expect(ids(moved.work.bookmarks.slice(0,4))).toEqual(['1','2','0','3'])
  expect(moved.undo.orders.size).toBe(3)
  expect(applyPositions(moved.work,moved.undo)).toEqual(data)
  const last=insert(data,'bookmarks','0',null)!
  expect(last.work.bookmarks.at(-1)?.id).toBe('0')
  expect(insert(last.work,'bookmarks','0','1')!.work).toEqual(data)
  expect(data).toEqual(catalog())
})

it('交错分类保留其他位置，分类导航不更改收藏',()=>{
  const data=catalog(5)
  data.bookmarks[4].order=100
  const {work}=insert(data,{categoryId:'x'},'4','0')!
  expect(ids(work.bookmarks)).toEqual(['4','1','0','3','2'])
  expect(work.bookmarks.map(b=>b.order)).toEqual([4,13,22,31,100])
  expect(work.bookmarks[1]).toEqual(data.bookmarks[1])
  expect(work.bookmarks[3]).toEqual(data.bookmarks[3])
  const sorted=insert(work,'categories','x',null)!
  expect(ids(sorted.work.categories)).toEqual(['y','x'])
  expect(sorted.work.bookmarks).toEqual(work.bookmarks)
})

it.each([0,8,9])('%i 个星标，常用取前八项，非星标位置不变',stars=>{
  const data=catalog(22,stars)
  expect(inScope(data,'favorites')).toHaveLength(stars)
  const result=insert(data,'favorites',String(2*(stars-1)),'0')
  if (!stars) return expect(result).toBeUndefined()
  const {work}=result!
  expect(ids(favorites(work.bookmarks))).toEqual([String(2*(stars-1)),'0','2','4','6','8','10','12'])
  expect(work.bookmarks.filter(b=>!b.favorite)).toEqual(data.bookmarks.filter(b=>!b.favorite))
  for (const {order,...item} of data.bookmarks)
    expect(work.bookmarks.find(b=>b.id===item.id)).toMatchObject(item)
})

it('空、单项、原位、目标丢失或不属于范围都取消',()=>{
  for (const n of [0,1]) expect(insert(catalog(n),'bookmarks','0',null)).toBeUndefined()
  const data=catalog(4)
  for (const dest of ['0','1','missing']) expect(insert(data,'bookmarks','0',dest)).toBeUndefined()
  expect(insert(data,'favorites','0','1')).toBeUndefined()
  expect(insert(data,{categoryId:'y'},'0',null)).toBeUndefined()
  expect(insert(data,'bookmarks','3',null)).toBeUndefined()
})
