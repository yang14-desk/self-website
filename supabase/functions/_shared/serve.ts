import { origin, project } from '../../../shared/target.ts'
import { handler } from './handler.ts'

declare const Deno:{env:{get:(name:string)=>string|undefined},serve:(fn:(r:Request)=>Promise<Response>)=>void}
const env=(name:string)=>Deno.env.get(name)??''
export function serve(endpoint:Parameters<typeof handler>[0]) {
  const url=env('SUPABASE_URL'), key=env('SUPABASE_ANON_KEY')
  if (url!==project || !key || env('BOOKMARKS_ORIGIN')!==origin) {
    throw Error('生产项目、认证参数或站点来源不匹配')
  }
  Deno.serve(handler(endpoint,{
    url,key,origin,
    // 公开库允许匿名读取，两个只读入口不加载仓库写入密钥。
    token:endpoint==='publish'?env('BOOKMARKS_GITHUB_TOKEN'):'',
    publishEnabled:env('BOOKMARKS_PUBLISH_ENABLED')==='true',
  }))
}
