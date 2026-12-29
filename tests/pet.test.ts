import {describe,expect,it} from 'vitest'
import { beamPath,castFrame } from '../src/app/pet/beamMotion'
import { currentAction, defaults, gestureFor, mediaType, originalMotion, powerAt, resolveClip, responseDuration, shotMs } from '../src/app/pet/model'

describe('本机桌宠',()=>{
  const pulse={start:0,size:120,origin:{x:110,y:510}}
  it('举手后俯身，蓄满不循环，松手发射后收手',()=>{
    expect([320,810,1500,8000].map(t=>castFrame(pulse,t))).toEqual([0,11,18,18])
    const shot={...pulse,released:8000}
    expect([8000,8690,8990].map(t=>castFrame(shot,t))).toEqual([18,29,36])
    expect(castFrame({...pulse,released:380},380)).toBe(18)
  })
  it('穿过瞄准点延伸出视口，未向右瞄准时水平发射，命中点留在屏内',()=>{
    const aim=beamPath(pulse,{x:510,y:210},1366,768)
    expect(aim.hit).toBe(500)
    expect(aim.angle).toBeCloseTo(Math.atan2(-300,400))
    expect(aim.length).toBeGreaterThan(850)
    const narrow=beamPath(pulse,{x:96,y:150},360,800)
    expect(narrow).toEqual(beamPath(pulse,null,360,800))
    expect(narrow.angle).toBe(0)
    expect(narrow.hit).toBeLessThan(250)
    expect(narrow.length).toBeGreaterThan(250)
  })
  it('长按识别后逐步蓄力，1.5 秒蓄满后不再增长',()=>{
    expect([0,320,910,1500,5000].map(powerAt)).toEqual([0,0,.5,1,1])
  })
  it('原版按骨骼时长收尾，保留自定义时长和未配置时的默认时长',()=>{
    expect([1,2,3].map(n=>responseDuration(defaults,gestureFor(n),true))).toEqual([1500,1233,733])
    expect(originalMotion(defaults,'focus',true)).toBe(true)
    expect(originalMotion(defaults,'focus',false)).toBe(false)
    expect(responseDuration(defaults,'hurt',false)).toBe(1800)
    const cast={file:new File([],'test.mp4'),duration:2.5}
    expect(responseDuration({...defaults,clips:{cast}},'cast',true)).toBe(2500)
    expect(originalMotion({...defaults,clips:{idle:cast}},'attack',true)).toBe(false)
  })
  it('按输入次数触发且专注优先，联动可关闭',()=>{
    expect([1,2,3,4].map(gestureFor)).toEqual(['attack','cast','hurt','hurt'])
    expect(currentAction(defaults,'focus','attack',true,false,16)).toBe('focus')
    expect(currentAction({...defaults,sync:false},'focus','attack',true,false,16)).toBe('attack')
    expect(currentAction({...defaults,interact:false},null,'hurt',true,false,16)).toBe('idle')
    expect(currentAction(defaults,'rest',null,false,false,8)).toBe('rest')
  })
  it('悬停、休眠及夜间边界',()=>{
    const tired={file:new File([],'test.png'),duration:0}
    const pet={...defaults,clips:{tired}}
    expect(currentAction(pet,null,null,true,true,0)).toBe('relax')
    expect(currentAction(pet,null,null,false,true,15)).toBe('rest')
    expect([22,23,0,5,6].map(h=>currentAction(pet,null,null,false,false,h))).toEqual(['idle','tired','tired','tired','idle'])
  })
  it('分配动作、找不到动作时优先使用自定义待机',()=>{
    const idle={file:new File([],'rest.png'),duration:0}
    const cast={file:new File([],'cast.mp4'),duration:3}
    const pet={...defaults,clips:{idle,cast}}
    expect(resolveClip(pet,'hurt')).toBe(idle)
    expect(resolveClip(pet,'cast')).toBe(cast)
    expect(resolveClip(defaults,'attack')).toBeUndefined()
  })
  it('光束素材独立于角色待机和双击施法，按导入视频时长收尾',()=>{
    const idle={file:new File([],'rest.png'),duration:0}
    const beam={file:new File([],'beam.mp4'),duration:3}
    const profile={...defaults,clips:{idle,beam}}
    expect(resolveClip({...defaults,clips:{idle}},'beam')).toBeUndefined()
    expect(resolveClip(profile,'beam')).toBe(beam)
    expect(resolveClip(profile,'cast')).toBe(idle)
    expect(responseDuration(profile,'beam')).toBe(3000)
    expect(responseDuration(defaults,'beam')).toBe(shotMs)
  })
  it('识别媒体头，排除改后缀的页面文件',()=>{
    const kind=(s:string)=>mediaType(Uint8Array.from(s,x=>x.charCodeAt(0)))
    expect(kind('RIFF0000WEBP')).toBe('image/webp')
    expect(kind('GIF89a')).toBe('image/gif')
    expect(kind('\x89PNG\r\n\x1a\n')).toBe('image/png')
    expect(kind('0000ftyp')).toBe('video/mp4')
    expect(kind('\x1a\x45\xdf\xa3')).toBe('video/webm')
    expect(kind('<svg>')).toBeNull()
  })
})
