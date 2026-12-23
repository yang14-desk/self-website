import { expect, test } from 'vitest'
import { hasPrivateData } from '../scripts/privacy'

test('拒绝便签标记、私钥、令牌和带签名的 JWT，不误报 SDK 类型前缀',()=>{
  const part='eyJ'+'a'.repeat(20)
  for(const sample of ['PRIVATE_NOTE_'+'CANARY_123','-----BEGIN '+'RSA PRIVATE KEY-----',
    'ghp_'+'x'.repeat(36),'github_pat_'+'x'.repeat(32),'sb_secret_'+'test',
    [part,part,'x'.repeat(30)].join('.')]) {
    expect(hasPrivateData(sample)).toBe(true)
  }
  expect(hasPrivateData('startsWith("sb_secret_") sb_publishable_test')).toBe(false)
})
