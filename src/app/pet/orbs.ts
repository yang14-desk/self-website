import type { Round } from '../../features/focus/clock'
import type { Row } from '../../features/workflow/model'

export const orbNames={lightning:'闪电',frost:'冰霜',dark:'黑暗',plasma:'等离子',glass:'玻璃'} as const
export type Orb=keyof typeof orbNames
export const kinds=Object.keys(orbNames) as Orb[]
export const maxSlots=7
export const evokeScale=3.35
export type Rack={slots:number,balls:Orb[],revision:number}
export const initialRack:Rack={slots:3,balls:[],revision:0}

// 以脚底中心为原点。实战图中三槽两端近似与头顶等高，扩容时增大半径。
export function orbLayout(slots:number,width:number,height:number,size:number) {
  const halfAngle=(slots===2?40:62)*Math.PI/180
  const radius=.86+Math.max(0,slots-3)*.035
  const body=Math.min(size,height/(.72+radius),width/1.48)
  const ry=body*radius
  // 固定按最大激发帧留边，避免放大贴图越界或在激发时临时重排。
  const nominal=body*.18
  const reach=Math.max(0,width/2-nominal*evokeScale/2-2)
  const rx=Math.min(ry,reach/Math.sin(halfAngle))
  const points=Array.from({length:slots},(_,i)=>{
    const a=slots===1?0:halfAngle*(1-2*i/(slots-1))
    return {x:rx*Math.sin(a),y:body*.58+ry*Math.cos(a)}
  })
  const spacing=slots>1?2*rx*Math.sin(halfAngle/(slots-1)):body
  return {points,actor:body*280/265,diameter:Math.min(nominal,spacing*.79)}
}

export function createdOrb(row:Row,today:string):Orb|undefined {
  if(row.version!==1)return
  if(row.table==='notes')return row.fields.body.trim()?'glass':undefined
  if(row.table!=='tasks'||row.fields.completed_at||row.fields.previous_id)return
  const day=row.fields.planned_on??row.fields.due_on
  if(!day||day<today)return
  return day===today?'lightning':'dark'
}

// 仅对已经写入计时存储的状态变化结算。标签页刷新、检查和继续不构成新一轮。
export function clockOrb(before:Round,after:Round):Orb|undefined {
  if(!after.free&&before.phase==='focus'&&before.state==='ready'&&after.phase==='focus'&&after.state==='running')return 'frost'
  if(before.phase==='rest'&&before.state==='running'&&after.phase==='focus'&&after.state==='ready')return 'plasma'
}

export function enqueue(rack:Rack,orb:Orb) {
  const full=rack.balls.length===rack.slots
  return {
    evoked:full?rack.balls[0]:undefined,
    next:{...rack,balls:[...rack.balls.slice(full?1:0),orb],revision:rack.revision+1},
  }
}
export function resizeRack(rack:Rack,slots:number):Rack {
  if(!Number.isInteger(slots)||slots<1||slots>maxSlots)throw Error('无效的球位数')
  if(slots===rack.slots)return rack
  return {slots,balls:rack.balls.slice(-slots),revision:rack.revision+1}
}
