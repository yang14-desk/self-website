import {expect,it} from 'vitest'
import {changedMinutes,validMinutes,rebaseInputs} from '../src/features/focus/durations'
import {advance,initial,remaining} from '../src/features/focus/clock'

const base={focus:25,rest:5},next={focus:45,rest:8}

it('时长沿用账号的正整数边界，局部提交只携带变化字段',()=>{
  expect([0,1,1.2,-1,NaN,2147483647,2147483648].map(validMinutes)).toEqual([false,true,false,false,false,true,false])
  expect(changedMinutes(base,base)).toEqual({})
  expect(changedMinutes(base,{...base,rest:8})).toEqual({rest:8})
})
it('保留输入时只带入未编辑字段的最新值，空输入也保留',()=>{
  expect(rebaseInputs(base,{focus:'30',rest:'5'},next)).toEqual({focus:'30',rest:'8'})
  expect(rebaseInputs(base,{focus:'25',rest:''},next)).toEqual({focus:'45',rest:''})
})
it('两阶段均按 A 生效，保留运行和暂停进度，重置或下一轮使用新值',()=>{
  for(const phase of ['focus','rest'] as const){
    const ready={phase,state:'ready'} as const
    expect(remaining(ready,next,0)).toBe(next[phase]*60000)
    const running=advance(ready,base,'start',0)
    const left=base[phase]*60000-7180
    expect(remaining(running,next,7180)).toBe(left)
    const pause=advance(running,next,'pause',7180)
    expect(remaining(pause,next,80000)).toBe(left)
    const reset=advance(pause,next,'reset',80000)
    if(phase==='focus')expect(reset).toMatchObject({state:'paused',confirm:'paused'})
    const confirmed=phase==='focus'?advance(reset,next,'discard',80001):reset
    expect(remaining(confirmed,next,80001)).toBe(next[phase]*60000)
    const end=advance(running,next,'check',base[phase]*60000)
    expect(end.state).toBe(initial.state)
    expect(remaining(end,next,0)).toBe(next[phase==='focus'?'rest':'focus']*60000)
  }
})
