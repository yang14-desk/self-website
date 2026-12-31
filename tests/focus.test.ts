import {expect,test} from 'vitest'
import {readFileSync,readdirSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {advance,initial,record,elapsed,stopwatch,type Round} from '../src/features/focus/clock'
import {aggregate,level,total,type Entry} from '../src/features/focus/history'
import {clockOrb} from '../src/app/pet/orbs'

const min=60000,mid=Date.parse('2026-01-01T00:00:00+08:00')
const pom=(start:number,len=25):Entry=>({id:crypto.randomUUID(),mode:'pomodoro',planned:len*min,reason:'complete',spans:[[mid+start*min,mid+(start+len)*min]]})
const today=(rows:Entry[])=>aggregate(rows,'Asia/Shanghai').get('2026-01-01')
test('F01 F02 时长和计次独立，提前结束与自由计时阈值',()=>{
  const free:Entry={...pom(60),mode:'free',reason:'manual',planned:0,spans:[[mid+60*min,mid+75*min],[mid+85*min,mid+105*min]]}
  expect(today([pom(0),pom(30),free,{...pom(180,12),planned:25*min,reason:'early'}])).toMatchObject({ms:97*min,count:3})
  expect(today([{...free,spans:[[mid,mid+299000]]},{...free,id:crypto.randomUUID(),spans:[[mid+300000,mid+600000]]}])).toMatchObject({ms:599000,count:1})
})
test('F03 F04 跨年、暂停和零点归属，重算时区',()=>{
  const row:Entry={...pom(-10),spans:[[mid-10*min,mid-5*min],[mid+5*min,mid+25*min]]}
  const split=aggregate([row],'Asia/Shanghai')
  expect(split.get('2025-12-31')).toMatchObject({ms:5*min,count:0})
  expect(split.get('2026-01-01')).toMatchObject({ms:20*min,count:1})
  expect(aggregate([row],'UTC').size).toBe(1)
  const r=advance(initial,{focus:25,rest:5},'start',mid-25*min)
  const result=record(r,mid+480*min,true)!
  expect(today([result])).toMatchObject({ms:0,count:1})
  expect(total(result.spans)).toBe(25*min)
  expect(aggregate([],'UTC').size).toBe(0)
})
test('F05 含交叠和包含，独立轮次分别计次',()=>{
  const rows=[pom(540),pom(555)]
  expect(today(rows)).toMatchObject({ms:40*min,count:2})
  expect(today([...rows,pom(556,3)])?.details.every(x=>x.overlap)).toBe(true)
  expect(today(rows.slice(1))).toMatchObject({ms:25*min,count:1})
})
test('F06 自由计时不发球，确认期间冻结，取消恢复原状态，兼容旧轮次',()=>{
  const d={focus:25,rest:5}
  const mode=advance(initial,d,'free',0)
  let r=advance(mode,d,'start',1)
  expect(clockOrb(mode,r)).toBeUndefined()
  r=advance(r,d,'reset',60001)
  expect(elapsed(r,80000)).toBe(min)
  r=advance(r,d,'cancel',90001)
  r=advance(r,d,'pause',120001)
  r=advance(advance(r,d,'reset',150001),d,'cancel',200001)
  expect(r.state).toBe('paused')
  expect(total(record(r,250000)!.spans)).toBe(90000)
  expect(advance(r,d,'resume',1000)).toMatchObject({state:'paused',anomaly:true})
  expect(stopwatch(3661900)).toBe('01:01:01')
  const old:Round={state:'running',phase:'focus',duration:60000,end:60000}
  expect(record(old,60000,true)).toBeUndefined()
  expect(advance(old,d,'check',61000)).toMatchObject({phase:'rest'})
})
test('F07 夏令时、闰日、分级与大量记录',()=>{
  const dst:Entry={...pom(0),spans:[[Date.parse('2024-03-10T05:00Z'),Date.parse('2024-03-11T05:00Z')]]}
  expect(aggregate([dst],'America/New_York').get('2024-03-10')?.ms).toBe(23*3600000)
  const t=Date.parse('2024-02-29T00:00Z')
  expect(aggregate([{...dst,spans:[[t-1,t+1]]}],'UTC').size).toBe(2)
  expect([0,1,29,30,59,60,119,120].map(n=>level(n*min,false))).toEqual([0,1,1,2,2,3,3,4])
  expect([0,1,2,3,4,5,6].map(n=>level(n,true))).toEqual([0,1,2,2,3,3,4])
  expect(today(Array.from({length:1203},(_,i)=>pom(i,1)))).toMatchObject({ms:1203*min,count:1203})
})
test('F08 隔离迁移、站主权限、重复请求、校验、分页与删除回执',async()=>{
  const db=await PGlite.create()
  try{
    await db.exec(readFileSync('supabase/tests/bootstrap.sql','utf8'))
    for(const f of readdirSync('supabase/migrations').filter(x=>x.endsWith('.sql')).sort())
      await db.exec(readFileSync('supabase/migrations/'+f,'utf8'))
    // 托管写入角色无权在运行时解析 auth 架构，沿用第四份迁移绑定的身份函数。
    await db.exec('revoke usage on schema auth from workbench_writer')
    const a='00000000-0000-4000-8000-000000000001'
    const call=async(op:string,data:object)=>(await db.query<{value:any}>('select focus_history($1,$2) as value',[op,JSON.stringify(data)])).rows[0].value
    await db.exec("insert into private.site_owner(user_id) values ('"+a+"'); set role anon")
    await expect(call('list',{})).rejects.toMatchObject({code:'42501'})
    await db.exec("reset role;set role authenticated;set request.jwt.claim.sub='00000000-0000-4000-8000-000000000002'")
    await expect(call('save',pom(0))).rejects.toMatchObject({code:'42501'})
    await db.exec("set request.jwt.claim.sub='"+a+"'")
    await expect(db.exec('select * from private.focus_entries')).rejects.toMatchObject({code:'42501'})
    const row=pom(0)
    expect(await call('save',row)).toBe('saved')
    expect(await call('save',row)).toBe('saved')
    expect(await call('save',{...pom(1),id:row.id})).toBe('conflict')
    expect((await call('list',{})).rows).toEqual([row])
    for(const spans of [[],[[30,20]],[[10,30],[20,40]],[[1,2]]])
      await expect(call('save',{...pom(1),spans})).rejects.toMatchObject({code:'22023'})
    expect(await call('delete',{id:row.id,version:2})).toBe('conflict')
    expect(await call('delete',{id:row.id,version:1})).toBe('deleted')
    expect(await call('save',row)).toBe('deleted')
    const empty=await call('list',{})
    expect(empty.rows).toEqual([])
    expect(await call('list',{known:empty.revision})).toEqual({unchanged:true})
    await db.query("select focus_history('save', $1::jsonb || jsonb_build_object('id',gen_random_uuid())) from generate_series(1,1003)",[JSON.stringify(row)])
    const first=await call('list',{}),next=await call('list',{after:first.rows.at(-1).id})
    expect(first.rows).toHaveLength(500)
    expect(next.rows).toHaveLength(500)
    expect((await call('list',{after:next.rows.at(-1).id})).rows).toHaveLength(3)
  }finally{await db.close()}
},30000)
