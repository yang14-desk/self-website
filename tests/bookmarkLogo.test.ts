import { describe, expect, it } from 'vitest'
import { bookmarkLogo } from '../src/features/bookmarks/bookmarkLogo'

describe('收藏图标', () => {
  it.each([
    ['chat.deepseek.com', 'deepseek'], ['www.chatgpt.com', 'chatgpt'],
    ['webofscience.clarivate.cn/wos/alldb/basic-search', 'wos'],
    ['www.ricedata.cn/gene/', 'ricedata'], ['www.ncbi.nlm.nih.gov', 'ncbi'],
    ['www.arabidopsis.org', 'tair'], ['rapdb.dna.naro.go.jp', 'rapdb'], ['www.seedseek.cn', 'seedseek'],
    ['vicfero.github.io/trimal', 'trimal'],
    ['itol.embl.de', 'itol'],
    ['www.primer3plus.com', 'primer'],
    ['blast.ncbi.nlm.nih.gov', 'blast'],
    ['meme-suite.org/meme', 'meme'],
    ['www.cnki.net', 'cnki'],
    ['scholar.google.com', 'scholar'],
    ['www.ebi.ac.uk/interpro', 'interpro'],
    ['www.uniprot.org', 'uniprot'],
    ['pfam.xfam.org', 'pfam'],
    ['www.rcsb.org', 'rcsb'],
    ['dtu.biolib.com/DeepTMHMM', 'biolib'],
    ['services.healthtech.dtu.dk/services/SignalP-6.0', 'signalp'],
    ['web.expasy.org/protparam', 'expasy'],
    ['smart.embl.de', 'smart'],
    ['atted.jp', 'atted'],
    ['bar.utoronto.ca', 'bar'],
    ['www.kegg.jp', 'kegg'],
    ['www.geneontology.org', 'geneontology'],
    ['www.ncbi.nlm.nih.gov/sites/batchentrez', 'batchentrez'],
    ['plants.ensembl.org', 'ensembl'],
    ['rice.uga.edu', 'rgap'],
    ['phytozome-next.jgi.doe.gov', 'phytozome'],
    ['string-db.org', 'string'],
    ['www.cncb.ac.cn', 'cncb'],
    ['shigen.nig.ac.jp/rice/oryzabase', 'oryzabase'],
    ['cbp60db.wlu.ca', 'cbp'],
    ['jaspar.elixir.no', 'jaspar'],
    ['plantregmap.gao-lab.org', 'plantregmap'],
    ['www.biorun.com', 'biorun'],
    ['www.tsingke.com.cn', 'tsingke'],
    ['abrc.osu.edu', 'abrc'],
    ['www.arashare.cn', 'arashare'],
    ['www.coolaber.com', 'coolaber'],
    ['ai-biolab.cn/predict', 'deeppts'],
    ['riceome.hzau.edu.cn/poppin', 'poppin'],
    ['www.majorbio.com', 'majorbio'],
    ['www.bic.ac.cn/test/venn', 'evenn'],
    ['db.genomics.cn/stomics/rice', 'rsta'],
    ['github.com', 'github'],
    ['rootcellatlas.org', 'rootcell'],
  ])('仅使用本地文件 %s', (path, name) => {
    const image = bookmarkLogo(new URL('https://' + path + '?q=sample#section'))
    expect(image).toContain('/logo-' + name + '.')
    expect(image).not.toContain('sample')
    expect(image).not.toMatch(/^https?:/)
  })
  it('区分主站、子产品和相似域名', () => {
    expect(bookmarkLogo(new URL('http://chatgpt.com/'))).toBe(bookmarkLogo(new URL('https://www.chatgpt.com/')))
    for (const path of ['www.ncbi.nlm.nih.gov/sites/batchentrez-old', 'pubmed.ncbi.nlm.nih.gov',
      'www.ebi.ac.uk/interpro-old', 'vicfero.github.io/other/', 'www.bic.ac.cn/test/venn2',
      'services.healthtech.dtu.dk/services/Other', 'db.genomics.cn/stomics', 'chatgpt.com.example.org', 'example.org/?site=www.seedseek.cn']) {
      expect(bookmarkLogo(new URL('https://' + path))).toBeUndefined()
    }
  })
})
