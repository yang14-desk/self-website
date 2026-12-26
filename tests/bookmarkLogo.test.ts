import { describe, expect, it } from 'vitest'
import { bookmarkLogo } from '../src/features/bookmarks/bookmarkLogo'

describe('收藏图标', () => {
  it.each([
    ['chat.deepseek.com', 'deepseek'], ['www.chatgpt.com', 'chatgpt'],
    ['webofscience.clarivate.cn/wos/alldb/basic-search', 'wos'],
    ['www.ricedata.cn/gene/', 'ricedata'], ['www.ncbi.nlm.nih.gov', 'ncbi'],
    ['www.arabidopsis.org', 'tair'], ['rapdb.dna.naro.go.jp', 'rapdb'], ['www.seedseek.cn', 'seedseek'],
  ])('仅使用本地文件 %s', (path, name) => {
    const image = bookmarkLogo(new URL('https://' + path + '?q=sample#section'))
    expect(image).toContain('/logo-' + name + '.')
    expect(image).not.toContain('sample')
    expect(image).not.toMatch(/^https?:/)
  })
  it('区分主站、子产品和相似域名', () => {
    expect(bookmarkLogo(new URL('http://chatgpt.com/'))).toBe(bookmarkLogo(new URL('https://www.chatgpt.com/')))
    for (const path of ['www.ncbi.nlm.nih.gov/sites/batchentrez', 'pubmed.ncbi.nlm.nih.gov',
      'blast.ncbi.nlm.nih.gov', 'chatgpt.com.example.org', 'example.org/?site=www.seedseek.cn']) {
      expect(bookmarkLogo(new URL('https://' + path))).toBeUndefined()
    }
  })
})
