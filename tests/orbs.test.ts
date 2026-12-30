import { describe,expect,it } from 'vitest'
import { clockOrb,createdOrb,enqueue,evokeScale,initialRack,kinds,orbLayout,resizeRack,type Rack } from '../src/app/pet/orbs'
import { advance,initial,type Round } from '../src/features/focus/clock'
import { fresh,newTask,workDay } from '../src/features/workflow/model'

describe('能量球队列',()=>{
  it('三档桌宠尺寸及所有容量下，最大激发帧也完整落在球位层内',()=>{
    for(const size of [96,120,144])for(const w of [178,223,247,300])for(let slots=1;slots<=7;slots++){
      const {points,diameter}=orbLayout(slots,w,330,size)
      for(const p of points)expect(Math.abs(p.x)+diameter*evokeScale/2).toBeLessThan(w/2)
    }
  })
  it('球位沿头顶单弧从右向左展开，在侧栏和试放区内对称且不相交',()=>{
    for(const [w,h] of [[178,86],[178,154],[178,270],[300,222]])for(let n=1;n<=7;n++){
      const {points,diameter,actor}=orbLayout(n,w,h,126)
      expect(points).toHaveLength(n)
      expect(actor).toBeLessThan(h)
      points.forEach(({x,y},i)=>{
        expect(Math.abs(x)+diameter/2).toBeLessThan(w/2)
        expect(y+diameter/2).toBeLessThan(h)
        expect(x).toBeCloseTo(-points[n-i-1].x)
        expect(y).toBeCloseTo(points[n-i-1].y)
        if(i>0){
          expect(x).toBeLessThan(points[i-1].x)
          expect(Math.hypot(points[i-1].x-x,points[i-1].y-y)).toBeGreaterThan(diameter)
        }
      })
    }
  })
  it('按工作时区区分今日与将来，计划日优先，未填写时用截止日',()=>{
    const day=workDay('Asia/Shanghai','2026-12-29T16:01:00Z')
    const t={...newTask(day),version:1}
    expect(createdOrb(t,day)).toBe('lightning')
    t.fields.planned_on='2026-12-31'
    t.fields.due_on=day
    expect(createdOrb(t,day)).toBe('dark')
    t.fields.planned_on=null
    expect(createdOrb(t,day)).toBe('lightning')
    t.fields.due_on=null
    expect(createdOrb(t,day)).toBeUndefined()
    t.fields.planned_on='2026-12-29'
    expect(createdOrb(t,day)).toBeUndefined()
  })
  it('编辑、完成、自动派生、空白便签与单独截止日期均不发球',()=>{
    const day='2026-12-29', task={...newTask(day),version:1}
    expect(createdOrb({...task,version:2},day)).toBeUndefined()
    task.fields.previous_id='old'
    expect(createdOrb(task,day)).toBeUndefined()
    task.fields.previous_id=null
    task.fields.completed_at='done'
    expect(createdOrb(task,day)).toBeUndefined()
    const note={...fresh('notes',{body:' '}),version:1}
    expect(createdOrb(note,day)).toBeUndefined()
    note.fields.body='想法'
    expect(createdOrb(note,day)).toBe('glass')
    expect(createdOrb({...note,version:2},day)).toBeUndefined()
    expect(createdOrb({...fresh('events',{title:'示例',due_on:day,resolved_at:null}),version:1},day)).toBeUndefined()
  })
  it('专注开始和休息自然到时各一次，重置、暂停、继续和重复检查均不发球',()=>{
    let r:Round=initial
    function step(act:Parameters<typeof advance>[2],now:number){
      const before=r
      r=advance(r,{focus:1,rest:1},act,now)
      return clockOrb(before,r)
    }
    expect(step('start',0)).toBe('frost')
    expect(step('start',0)).toBeUndefined()
    expect(step('pause',500)).toBeUndefined()
    expect(step('resume',1000)).toBeUndefined()
    expect(step('check',60500)).toBeUndefined()
    expect(step('start',61000)).toBeUndefined()
    expect(step('reset',62000)).toBeUndefined()
    expect(step('start',63000)).toBeUndefined()
    expect(step('check',123000)).toBe('plasma')
    expect(step('check',123100)).toBeUndefined()
  })
  it('默认三槽，恰好填满不激发，之后逐个首出尾入',()=>{
    let rack=initialRack
    const out=kinds.map(kind=>{const {next,evoked}=enqueue(rack,kind);rack=next;return evoked})
    expect(out).toEqual([undefined,undefined,undefined,'lightning','frost'])
    expect(rack.balls).toEqual(['dark','plasma','glass'])
    expect(initialRack.balls).toEqual([])
  })
  it('同类可以重复。扩容保序，缩容保留最近的球，单槽可用',()=>{
    let r:Rack=resizeRack(initialRack,7)
    for(const k of [...kinds,...kinds])r=enqueue(r,k).next
    expect(r.balls).toEqual(['plasma','glass',...kinds])
    expect(resizeRack(r,3).balls).toEqual(['dark','plasma','glass'])
    expect(resizeRack(resizeRack(r,2),6).balls).toEqual(['plasma','glass'])
    expect(enqueue(resizeRack(r,1),'glass').evoked).toBe('glass')
    for(const v of [0,8,9,10,11,1.5,NaN])expect(()=>resizeRack(r,v)).toThrow()
  })
})
