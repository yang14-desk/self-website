import { readFileSync, appendFileSync } from 'node:fs'
import { allowRelease } from './production.ts'

const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, 'utf8'))
const allowed = allowRelease(process.env, event)
if (!allowed && process.env.GITHUB_EVENT_NAME === 'workflow_dispatch') {
  throw Error('手动发布需要确认当前 main 的完整提交编号')
}
appendFileSync(process.env.GITHUB_OUTPUT!, 'allowed=' + allowed + '\n')
