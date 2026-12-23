import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const git = (...args:string[]) => execFileSync('git', args, {encoding:'utf8'}).trim()
const commitSha = git('rev-parse','HEAD')
const blobSha = git('rev-parse','HEAD:data/bookmarks.json')
if ((process.env.GITHUB_ACTIONS && process.env.GITHUB_SHA !== commitSha) ||
    git('hash-object','--no-filters','data/bookmarks.json') !== blobSha ||
    git('status','--porcelain','--untracked-files=normal')) {
  throw Error('候选版本或工作目录不一致')
}
writeFileSync('dist/version.json',JSON.stringify({commitSha,blobSha}))
