import { readFileSync } from 'node:fs'

// 只构造部署文件，不读取项目配置、密钥或草稿，也不连接网络。
const read=(file:string)=>readFileSync(file,'utf8')
function replaceOnce(source:string,from:string,to:string) {
  if (source.split(from).length!==2) throw Error('函数源文件已变更，请重新核对打包规则')
  return source.replace(from,to)
}

export function readonlyFunction(endpoint:'base'|'status') {
  if (endpoint!=='base' && endpoint!=='status') throw Error('只允许打包两个只读入口')
  return buildFunction(endpoint,true)
}

// 仅在明确授权后使用。基线入口可读取开关，只有发布入口读取写入凭证。
export function publishingFunction(endpoint:'base'|'publish') {
  if (endpoint!=='base' && endpoint!=='publish') throw Error('非发布联调入口')
  return buildFunction(endpoint,false)
}

function buildFunction(endpoint:'base'|'status'|'publish',readonly:boolean) {
  const name='bookmarks-'+endpoint
  const root='supabase/functions/'
  const entry=read(root+name+'/index.ts')
  if (entry.replaceAll('\r\n','\n').trim()!=="import { serve } from '../_shared/serve.ts'\nserve('"+endpoint+"')") {
    throw Error('入口与目标函数不符')
  }
  const source=replaceOnce(read(root+'_shared/serve.ts'),'../../../shared/','../shared/')
  const serve=endpoint==='publish'?source:replaceOnce(source,
    "token:endpoint==='publish'?env('BOOKMARKS_GITHUB_TOKEN'):''","token:''")
  const files=[
    {name:'index.ts',content:replaceOnce(entry,'../_shared/','./_shared/')},
    {name:'deno.json',content:read(root+name+'/deno.json')},
    {name:'_shared/serve.ts',content:readonly?replaceOnce(serve,"env('BOOKMARKS_PUBLISH_ENABLED')==='true'",'false'):serve},
    {name:'_shared/handler.ts',content:read(root+'_shared/handler.ts').replaceAll('../../../shared/','../shared/')},
    {name:'shared/bookmarks.ts',content:read('shared/bookmarks.ts')},
    {name:'shared/target.ts',content:read('shared/target.ts')},
  ]
  if (files.some(file=>/sb_secret_|sb_publishable_|github_pat_|gh[pousr]_[a-z0-9]{30,}/i.test(file.content))) {
    throw Error('函数包中存在凭证特征')
  }
  if (readonly && files.some(file=>/BOOKMARKS_GITHUB_TOKEN|BOOKMARKS_PUBLISH_ENABLED/.test(file.content))) {
    throw Error('只读包不能携带写入配置')
  }
  return {name,entrypoint_path:'index.ts',import_map_path:'deno.json',verify_jwt:true,files}
}
