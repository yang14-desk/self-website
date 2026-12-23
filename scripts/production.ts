import { createHash } from 'node:crypto'
import { base, repo, project, keyHash } from '../shared/target.ts'

export function productionConfig(env: NodeJS.ProcessEnv) {
  const key = env.SUPABASE_PUBLISHABLE_KEY
  if (env.SITE_BASE !== base || env.SUPABASE_URL !== project ||
      !key || !/^sb_publishable_[\w-]+$/.test(key) ||
      createHash('sha256').update(key).digest('hex') !== keyHash) {
    throw Error('生产路径、项目或可发布密钥不匹配')
  }
  if (env.GITHUB_ACTIONS && (env.GITHUB_REPOSITORY !== repo || env.GITHUB_REF !== 'refs/heads/main')) {
    throw Error('非正式仓库或分支')
  }
  if (Object.keys(env).some(k=>/^VITE_|^BOOKMARKS_GITHUB_TOKEN$|^SUPABASE_(SERVICE_ROLE|SECRET)_KEY$|^GITHUB_CLIENT_SECRET$/i.test(k))) {
    throw Error('构建不接受额外注入参数')
  }
  return {url:project,key}
}

export function allowRelease(env: NodeJS.ProcessEnv, event: {
  created?:boolean, deleted?:boolean, before?:string, after?:string, inputs?:{commit?:string}
}) {
  const sha = /^[0-9a-f]{40}$/
  if (env.GITHUB_REPOSITORY !== repo || env.GITHUB_REF !== 'refs/heads/main' ||
      !env.GITHUB_SHA || !sha.test(env.GITHUB_SHA) || /^0+$/.test(env.GITHUB_SHA)) return false
  if (env.GITHUB_EVENT_NAME === 'workflow_dispatch') return event.inputs?.commit === env.GITHUB_SHA
  return env.GITHUB_EVENT_NAME === 'push' && env.PAGES_AUTO_DEPLOY === 'true' &&
    event.created === false && event.deleted === false && event.after === env.GITHUB_SHA &&
    !!event.before && sha.test(event.before) && !/^0+$/.test(event.before)
}
