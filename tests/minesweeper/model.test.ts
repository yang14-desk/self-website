import { expect,it } from 'vitest'
import { custom,digits,occupied } from '../../src/features/minesweeper/model'
import { applyAction,DIFFICULTIES,newGame,statusOf } from '../../src/features/minesweeper/upstream/engine/game'
import { applyTouch } from '../../src/features/minesweeper/upstream/ui/touch'
import { cycleMarker,reveal,seededRandom } from './testHelpers'

const cell={row:0,col:0}
it('自定义边界、首翻和标记保护',()=>{
  for(const [w,h,m] of [[9,9,1],[30,24,719]]) {
    const d=custom(String(w),String(h),String(m))
    if(typeof d==='string') throw Error(d)
    const game=newGame(d,{random:seededRandom(2)})
    expect(occupied(game)).toBe(false)
    const flag=applyAction(game,cycleMarker(cell))
    expect(occupied(flag)).toBe(true)
    expect(occupied(applyAction(flag,cycleMarker(cell)))).toBe(true)
    expect(statusOf(applyAction(game,reveal(cell)))).toBe('won')
  }
  for(const v of ['0','81','','0.2','-1','1e1']) expect(typeof custom('9','9',v)).toBe('string')
  for(const v of ['8','31','','9.2']) expect(typeof custom(v,'9','1')).toBe('string')
  expect(typeof custom('9','25','1')).toBe('string')
  expect([0,-1,-99,-719,719].map(digits)).toEqual(['000','-01','-99','-719','719'])
})

it.each(DIFFICULTIES)('$name 首翻四角、边与中心安全',d=>{
  for(let seed=1;seed<=12;seed++) for(const row of [0,d.height>>1,d.height-1])
    for(const col of [0,d.width>>1,d.width-1]) {
      const g=newGame(d,{random:seededRandom(seed)})
      expect(statusOf(applyAction(g,reveal({row,col})))).not.toBe('lost')
    }
})

it('长按、抬手、第二指、滚动与取消',()=>{
  const game=newGame(DIFFICULTIES[0],{random:Math.random})
  const down={type:'down',cell,at:{x:0,y:0},pointer:1} as const
  const {touch}=applyTouch(undefined,game,down,0)
  const held=applyTouch(touch,game,{type:'held'},300)
  const up={type:'up',pointer:1} as const
  expect(held.intent?.type).toBe('cycleMarker')
  expect(applyTouch(held.touch,game,up,301).intent).toBeUndefined()
  expect(applyTouch(touch,game,up,299).intent?.type).toBe('reveal')
  for(const event of [{...down,pointer:2},{type:'move',at:{x:12,y:4},pointer:1},{type:'cancel',pointer:1}] as const) {
    expect(applyTouch(touch,game,event,40).touch).toBeUndefined()
  }
})
