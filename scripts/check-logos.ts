import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

// 仅接受已核对来源的图标内容，换图时与来源记录一起更新。
const approved = new Map(Object.entries({
  chatgpt: 'd838a3198d4c12dc45309d15a3692a8cee6ee4bfc521353c28132a3caff144f7',
  deepseek: 'dcd634210dc34737ccb924553ef9785d15bc91ae68a7b2c35498b219754cb2ba',
  ncbi: '761b2ee25f78b4ca5a363bf5165b2c42577e2da1807e5a7bb52e9794db5d0130',
  rapdb: '9336ea6c873b51198189d432438a722d1b3d7458f8756a2172e99a1ac9b19832',
  ricedata: '65527e3c013546889fac78018665d3e5b10c93be78df56bae8d2cb13320d40e8',
  seedseek: 'ddc76941fa01a4fb119e64964267e71a870426928035c5ed59fae36dfbc9556e',
  wos: '8e2b08dcb3029ea3535a61e02a3f41fa132ccda89f27af38f82434e8bdceb47e',
}))

export function checkLogo(path:string) {
  const match = /^dist\/assets\/logo-([a-z]+)-[\w-]+\.png$/.exec(path)
  if (!match) return false
  const bytes = readFileSync(path)
  const size = (offset:number) => bytes.readUInt32BE(offset)
  if (bytes.length < 24 || bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
      [size(16), size(20)].some(n => n < 1 || n > 512) ||
      createHash('sha256').update(bytes).digest('hex') !== approved.get(match[1])) {
    throw Error('收藏图标与已核对的资源不一致')
  }
  return true
}
