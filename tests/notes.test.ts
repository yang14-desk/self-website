import {test,expect} from 'vitest'
import {collect} from '../src/features/workflow/repository'
import {blank,recentNotes,filterNotes,indexNotes,joinNote,noteLength,splitNote} from '../src/features/workflow/noteModel'

test('旧稿无损拆合、空行缩进、组合表情和标点计数',()=>{
  for(const text of ['','\n',' \r\n  组会 \r\n\r\n  正文\n','\t\n\t','<b>标题</b>','\n\n    A\nB']) {
    expect(joinNote(splitNote(text))).toBe(text)
  }
  expect(noteLength('👨‍👩‍👧‍👦 \né 你好！')).toBe(5)
  expect(noteLength(' \n ')).toBe(0)
})
const row=(id:string,date:string,body='同名',is_pinned=false)=>({
  ...blank(),id,version:1,updated_at:date+'T16:01:00Z',fields:{body,is_pinned},
})
test('工作时区、跨年、午夜、七日边界、相同更新时间及置顶去重',()=>{
  const rows=[row('b','2026-01-06'),row('a','2026-01-06'),row('c','2026-01-05'),
    row('d','2026-01-04'),row('e','2025-12-31'),row('f','2025-12-30'),row('p','2025-12-01','   ',true)]
  const items=indexNotes(rows,'2026-01-07','Asia/Shanghai')
  expect(items.map(i=>i.row.id)).toEqual(['p','a','b','c','d','e','f'])
  expect(items.map(i=>i.group)).toEqual([0,1,1,2,3,3,4])
  expect(items[0]).toMatchObject({label:'2025年12月2日',title:'未命名便签'})
  expect(items[1]).toMatchObject({label:'00:01',summary:''})
  expect(indexNotes(rows,'2026-01-08','Asia/Shanghai').map(i=>i.group)).toEqual([0,2,2,3,3,4,4])
  expect(indexNotes(rows,'2026-01-07','UTC')[1].group).toBe(2)
})
test('完整分页、正文深处字面搜索、同名和千条筛选',async()=>{
  const rows=Array.from({length:1000},(_,i)=>row(String(i).padStart(4,'0'),'2026-01-04',
    '\n  同名\n\n  摘要'+i+'\n'+(i===250?'[ABC] 配色':'其他')))
  const loaded=await collect(async id=>{
    const offset=id?Number(id)+1:0
    return {data:rows.slice(offset,offset+250),count:rows.length-offset}
  })
  const items=indexNotes(loaded,'2026-01-05','Asia/Shanghai')
  expect(items[250]).toMatchObject({summary:'摘要250',title:'同名'})
  const start=performance.now()
  for(let i=0;i<100;i++) expect(filterNotes(items,' [aBc] ')).toMatchObject([{summary:'[ABC] 配色',row:{id:'0250'}}])
  console.log('1000 条搜索 100 次耗时',Math.round(performance.now()-start),'ms')
  expect(filterNotes(items,'同名')).toHaveLength(1000)
  expect(filterNotes(items,'.*')).toHaveLength(0)
  await expect(collect(async id=>({data:id?[]:rows.slice(0,250),count:id?751:1000}))).rejects.toThrow()
})

test('B 首页按修改时间取三条，同名按 ID 区分，旧置顶不挤占名额',()=>{
  const rows=[row('p','2025-12-01','置顶',true),row('b','2026-01-05'),row('a','2026-01-05'),row('c','2026-01-04')]
  expect(recentNotes(rows,'2026-01-07','UTC').map(i=>i.row.id)).toEqual(['a','b','c'])
  expect(rows[0].id).toBe('p')
  expect(recentNotes([],'2026-01-07','UTC')).toEqual([])
})
