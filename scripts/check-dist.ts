import { readFileSync, readdirSync } from 'node:fs'
import { parseCatalog } from '../shared/bookmarks.ts'
import { isDeepStrictEqual } from 'node:util'
import { productionConfig } from './production.ts'
import { base, repo } from '../shared/target.ts'
import { checkLogo } from './check-logos.ts'
import { hasPrivateData } from './privacy.ts'
import { petFiles } from './pet-files.ts'
import { createHash } from 'node:crypto'

const config=productionConfig(process.env)
let js=''
const remaining=new Map(petFiles)
for (const entry of readdirSync('dist', { recursive: true, withFileTypes: true })) {
  if (entry.isDirectory()) continue
  const path = (entry.parentPath + '/' + entry.name).replaceAll('\\', '/')
  if (entry.isFile() && checkLogo(path)) continue
  if (entry.isFile() && path.startsWith('dist/local-pet/')) {
    const name=path.slice(5)
    if (remaining.get(name)!==createHash('sha256').update(readFileSync(path)).digest('hex')) {
      throw Error('桌宠文件不在核准清单内或内容已变动')
    }
    remaining.delete(name)
    continue
  }
  if (!entry.isFile() || !/^dist\/(index\.html|data\/bookmarks\.json|version\.json|assets\/[\w.-]+\.(js|css|svg))$/.test(path)) {
    throw Error('产物中含有未允许的文件')
  }
  const source = readFileSync(path, 'utf8')
  if (path.endsWith('.js')) js+=source+'\n'
  if (/self-website-preview|yang-14\.github\.io|isolated-example|sb_publishable_test|127\.0\.0\.1:5173/i.test(source) ||
      [...source.matchAll(/https:\/\/[a-z0-9-]+\.supabase\.co/gi)].some(m=>m[0]!==config.url) ||
      [...source.matchAll(/sb_publishable_[\w-]+/g)].some(m=>m[0]!==config.key)) {
    throw Error('检测到其他环境的地址或可发布密钥')
  }
  if (source.includes('本机演示 ·') || source.includes('执行站主读写检查') || source.includes('核对发布保护')) throw Error('构建包含演示或检查入口')
  // SDK 使用 startsWith 判断密钥类型。单独的类型前缀无凭据内容。
  if (hasPrivateData(source) || /github_pat_|plant_bioinfo_favorites|SUPABASE_SERVICE_ROLE_KEY/i.test(source)) {
    throw Error('产物中发现敏感特征')
  }
}
if(remaining.size || !js.includes('桌宠设置') || !js.includes('超能光束') || !js.includes('能量球设置')) throw Error('桌宠素材或设置缺失')
const load = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
const html=readFileSync('dist/index.html','utf8')
if (!html.includes('src="'+base+'assets/') || !js.includes(config.url) || !js.includes(config.key) ||
    !js.includes(repo) || !js.includes('/actions/runs/')) throw Error('正式站路径、登录或重跑目标缺失')
const version=load('dist/version.json')
if (!/^[a-f0-9]{40}$/.test(version.commitSha) || !/^[a-f0-9]{40}$/.test(version.blobSha) ||
    !isDeepStrictEqual(load('dist/data/bookmarks.json'),parseCatalog(load('data/bookmarks.json')))) {
  throw Error('公开收藏或版本不匹配')
}
console.log('产物路径、敏感特征和公开收藏一致性检查通过')
