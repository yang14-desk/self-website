import { expect,it } from 'vitest'
import { scoreBook,playClock } from '../../src/features/minesweeper/session'
import { BEGINNER,EXPERT,elapsedSeconds,applyAction,newGame } from '../../src/features/minesweeper/upstream/engine/game'
import { reveal } from './testHelpers'

it('重叠暂停和毫秒余量',()=>{
  let now=0
  const clock=playClock(()=>now)
  clock.setActive(true)
  const game=applyAction(newGame(BEGINNER,{random:()=>0}),reveal({row:0,col:0},clock.read()))
  now=27400
  clock.setActive(false)
  now+=500
  clock.setActive(false)
  now+=59500
  clock.setActive(true)
  expect(elapsedSeconds(game,clock.read())).toBe(28)
  now+=600
  expect(elapsedSeconds(game,clock.read())).toBe(29)
  now+=1e7
  expect(elapsedSeconds(game,clock.read())).toBe(999)
})

it('按身份、难度取较小值，跳过自定义，异常时仅写内存',()=>{
  const data=new Map<string,string>()
  const store=()=>({getItem:(id:string)=>data.get(id)??null,setItem:(id:string,v:string)=>data.set(id,v)} as unknown as Storage)
  const guest=scoreBook('guest',store), owner=scoreBook('owner',store)
  guest.best(BEGINNER,32)
  expect(guest.best(BEGINNER,34).value).toBe(32)
  expect(owner.best(BEGINNER).value).toBeUndefined()
  expect(guest.best(EXPERT).value).toBeUndefined()
  guest.best({...BEGINNER,name:'Custom'},1)
  expect(data.size).toBe(1)
  const id=guest.key(BEGINNER)!
  data.set(id,'23')
  expect(guest.best(BEGINNER,27).value).toBe(23)
  for(const bad of ['-1','0','1000','1.2','{}']) {
    data.set(id,bad)
    expect(guest.best(BEGINNER,20)).toEqual({value:20,temporary:true})
    expect(data.get(id)).toBe(bad)
  }
  const blocked=scoreBook('owner',()=>{throw Error()})
  blocked.best(BEGINNER,9)
  expect(blocked.best(BEGINNER)).toEqual({value:9,temporary:true})
})
