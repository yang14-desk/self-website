import abrc from './logos/logo-abrc.png?no-inline'
import arashare from './logos/logo-arashare.png?no-inline'
import atted from './logos/logo-atted.png?no-inline'
import bar from './logos/logo-bar.png?no-inline'
import batchentrez from './logos/logo-batchentrez.png?no-inline'
import biolib from './logos/logo-biolib.png?no-inline'
import biorun from './logos/logo-biorun.png?no-inline'
import blast from './logos/logo-blast.png?no-inline'
import cbp from './logos/logo-cbp.png?no-inline'
import chatgpt from './logos/logo-chatgpt.png?no-inline'
import cncb from './logos/logo-cncb.png?no-inline'
import cnki from './logos/logo-cnki.png?no-inline'
import coolaber from './logos/logo-coolaber.png?no-inline'
import deeppts from './logos/logo-deeppts.png?no-inline'
import deepseek from './logos/logo-deepseek.png?no-inline'
import ensembl from './logos/logo-ensembl.png?no-inline'
import evenn from './logos/logo-evenn.png?no-inline'
import expasy from './logos/logo-expasy.png?no-inline'
import geneontology from './logos/logo-geneontology.png?no-inline'
import github from './logos/logo-github.png?no-inline'
import interpro from './logos/logo-interpro.png?no-inline'
import itol from './logos/logo-itol.png?no-inline'
import jaspar from './logos/logo-jaspar.png?no-inline'
import kegg from './logos/logo-kegg.png?no-inline'
import majorbio from './logos/logo-majorbio.png?no-inline'
import meme from './logos/logo-meme.png?no-inline'
import ncbi from './logos/logo-ncbi.png?no-inline'
import oryzabase from './logos/logo-oryzabase.png?no-inline'
import pfam from './logos/logo-pfam.png?no-inline'
import phytozome from './logos/logo-phytozome.png?no-inline'
import plantregmap from './logos/logo-plantregmap.png?no-inline'
import poppin from './logos/logo-poppin.png?no-inline'
import primer from './logos/logo-primer.png?no-inline'
import rapdb from './logos/logo-rapdb.png?no-inline'
import rcsb from './logos/logo-rcsb.png?no-inline'
import rgap from './logos/logo-rgap.png?no-inline'
import ricedata from './logos/logo-ricedata.png?no-inline'
import rootcell from './logos/logo-rootcell.png?no-inline'
import rsta from './logos/logo-rsta.png?no-inline'
import scholar from './logos/logo-scholar.png?no-inline'
import seedseek from './logos/logo-seedseek.png?no-inline'
import signalp from './logos/logo-signalp.png?no-inline'
import smart from './logos/logo-smart.png?no-inline'
import string from './logos/logo-string.png?no-inline'
import tair from './logos/logo-tair.svg?no-inline'
import trimal from './logos/logo-trimal.png?no-inline'
import tsingke from './logos/logo-tsingke.png?no-inline'
import uniprot from './logos/logo-uniprot.png?no-inline'
import wos from './logos/logo-wos.png?no-inline'

// 只通过明确的主机名与产品路径选择本地文件。TAIR 使用独立绘制的植物图形。
export function bookmarkLogo({ hostname, pathname }: URL) {
  const under = (path: string) => pathname === path || pathname.startsWith(path + '/')
  switch (hostname) {
    case 'abrc.osu.edu': return abrc
    case 'ai-biolab.cn': return under('/predict') ? deeppts : undefined
    case 'atted.jp': return atted
    case 'bar.utoronto.ca': return bar
    case 'blast.ncbi.nlm.nih.gov': return blast
    case 'cbp60db.wlu.ca': return cbp
    case 'db.genomics.cn': return under('/stomics/rice') ? rsta : undefined
    case 'dtu.biolib.com': return under('/DeepTMHMM') ? biolib : undefined
    case 'github.com': return github
    case 'itol.embl.de': return itol
    case 'jaspar.elixir.no': return jaspar
    case 'meme-suite.org': return under('/meme') ? meme : undefined
    case 'pfam.xfam.org': return pfam
    case 'phytozome-next.jgi.doe.gov': return phytozome
    case 'plantregmap.gao-lab.org': return plantregmap
    case 'plants.ensembl.org': return ensembl
    case 'rice.uga.edu': return rgap
    case 'riceome.hzau.edu.cn': return under('/poppin') ? poppin : undefined
    case 'rootcellatlas.org': return rootcell
    case 'scholar.google.com': return scholar
    case 'services.healthtech.dtu.dk': return under('/services/SignalP-6.0') ? signalp : undefined
    case 'shigen.nig.ac.jp': return under('/rice/oryzabase') ? oryzabase : undefined
    case 'smart.embl.de': return smart
    case 'string-db.org': return string
    case 'vicfero.github.io': return under('/trimal') ? trimal : undefined
    case 'web.expasy.org': return under('/protparam') ? expasy : undefined
    case 'www.arashare.cn': return arashare
    case 'www.bic.ac.cn': return under('/test/venn') ? evenn : undefined
    case 'www.biorun.com': return biorun
    case 'www.cncb.ac.cn': return cncb
    case 'www.cnki.net': return cnki
    case 'www.coolaber.com': return coolaber
    case 'www.ebi.ac.uk': return under('/interpro') ? interpro : undefined
    case 'www.geneontology.org': return geneontology
    case 'www.kegg.jp': return kegg
    case 'www.majorbio.com': return majorbio
    case 'www.primer3plus.com': return primer
    case 'www.rcsb.org': return rcsb
    case 'www.tsingke.com.cn': return tsingke
    case 'www.uniprot.org': return uniprot
    case 'chat.deepseek.com': return deepseek
    case 'chatgpt.com':
    case 'www.chatgpt.com': return chatgpt
    case 'webofscience.clarivate.cn':
    case 'www.webofscience.com':
    case 'webofscience.com': return wos
    case 'www.ricedata.cn':
    case 'ricedata.cn': return ricedata
    case 'ncbi.nlm.nih.gov':
    case 'www.ncbi.nlm.nih.gov':
      if (under('/sites/batchentrez')) return batchentrez
      return pathname === '/' ? ncbi : undefined
    case 'www.arabidopsis.org':
    case 'arabidopsis.org': return tair
    case 'rapdb.dna.naro.go.jp': return rapdb
    case 'www.seedseek.cn':
    case 'seedseek.cn': return seedseek
  }
}
