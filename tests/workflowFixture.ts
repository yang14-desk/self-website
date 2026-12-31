import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, type BrowserContext, type Page } from '@playwright/test'

// 模拟认证与网关。每轮均在独立内存库执行项目迁移和实际 write_owned。
export async function isolated() {
  const db=await PGlite.create()
  const owner='00000000-0000-4000-8000-000000000001'
  await db.exec(readFileSync('supabase/tests/bootstrap.sql','utf8'))
  for (const file of readdirSync('supabase/migrations').filter(x=>x.endsWith('.sql')).sort()) {
    await db.exec(readFileSync('supabase/migrations/'+file,'utf8'))
  }
  await db.exec(`revoke usage on schema auth from workbench_writer;
    insert into private.site_owner(user_id) values ('${owner}');
    set request.jwt.claim.sub = '${owner}'; set role authenticated;
    insert into preferences(time_zone) values ('Asia/Shanghai')`)
  const tables=['tasks','projects','notes','events','preferences']
  const control={dropFocus:false,holdNote:Promise.resolve(),holdTask:Promise.resolve(),lastWrite:0,noteLimit:2,failNotes:false,dropTask:false,dropNote:false,noteWrites:0,taskReads:0,failPage:false}
  async function attach(context:BrowserContext,root:string) {
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url())
      if (url.href.startsWith(root)) return route.continue()
      if (url.origin!=='https://isolated-example.supabase.co') return route.abort()
      if (req.method()==='OPTIONS') return route.fulfill({status:204})
      const send=(json:unknown)=>route.fulfill({json})
      if (url.pathname==='/auth/v1/settings') return send({external:{github:true}})
      if (url.pathname==='/auth/v1/authorize') return route.fulfill({status:302,headers:{location:root+'?code=sample'}})
      if (url.pathname==='/auth/v1/token') return send({access_token:'test-access',refresh_token:'test-refresh',
        expires_in:3600,token_type:'bearer',user:{id:owner,app_metadata:{provider:'github'}}})
      if (url.pathname==='/auth/v1/logout') return route.fulfill({status:204})
      const path=url.pathname.split('/').at(-1)!
      if (path==='is_site_owner') return send(true)
      if (req.method()==='POST') {
        const body=req.postDataJSON(),rpc=path==='write_owned'
        if(path==='focus_history'){
          const {rows}=await db.query<{result:unknown}>('select focus_history($1,$2) as result',
            [body.operation,JSON.stringify(body.payload)])
          if(body.operation==='save'&&control.dropFocus){control.dropFocus=false;return route.abort()}
          return send(rows[0].result)
        }
        if(path==='task_action') {
          const {rows}=await db.query<{result:unknown}>('select task_action($1,$2,$3,$4,$5) as result',
            [body.row_id,body.expected,body.action,JSON.stringify(body.changes),body.token])
          control.lastWrite=Date.now()
          return send(rows[0].result)
        }
        if (!rpc && (!tables.includes(path) || Object.keys(body).some(k=>!/^\w+$/.test(k)))) return route.abort()
        const keys=Object.keys(body)
        const {rows}=await db.query<{result:unknown}>(rpc?'select write_owned($1,$2,$3,$4) as result':
          'insert into '+path+' ('+keys.join(',')+') values ('+keys.map((_,i)=>'$'+(i+1)).join(',')+') returning to_jsonb('+path+') as result',
          rpc?[body.target,body.row_id,body.expected,body.changes&&JSON.stringify(body.changes)]:Object.values(body))
        control.lastWrite=Date.now()
        if((body.target??path)==='tasks'&&control.dropTask) {control.dropTask=false;return route.abort()}
        if ((body.target??path)==='notes') { control.noteWrites++; await control.holdNote; if(control.dropNote) {control.dropNote=false;return route.abort()} }
        return send(rows[0].result)
      }
      if (!tables.includes(path)&&path!=='tasks_with_steps') return route.abort()
      const id=url.searchParams.get('id')
      const where=id?' where id '+(id.startsWith('gt.')?'>':'=')+' $1':''
      const {rows}=await db.query<{r:unknown}>('select to_jsonb(t) r from '+path+' t'+where+' order by id',id?[id.slice(3)]:[])
      // 故意将服务端每页上限调低，检验客户端处理短页。
      if(path==='notes'&&control.failNotes&&id) return route.fulfill({status:400,json:{code:'test'}})
      const page=rows.slice(0,path==='notes'?control.noteLimit:2).map(x=>x.r)
      if (path==='tasks'||path==='tasks_with_steps') {
        control.taskReads++
        if (id && control.failPage) return route.fulfill({status:400,json:{code:'test'}})
        await control.holdTask
      }
      return route.fulfill({json:page,headers:{
        'content-range':(page.length?'0-'+(page.length-1):'*')+'/'+rows.length,
        'access-control-expose-headers':'Content-Range',
      }})
    })
  }
  async function login(page:Page,root:string,hash='#/') {
    await attach(page.context(),root)
    await page.goto(root+hash)
    await page.getByText('站主登录').click()
    await expect(page.locator('.research .panel').first()).toBeVisible()
    await expect(page.locator('.fetch-error')).toHaveCount(0)
  }
  return {db,login,control}
}
