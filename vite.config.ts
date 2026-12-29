import { readFileSync } from 'node:fs'
import { productionConfig } from './scripts/production.ts'
import { petFiles } from './scripts/pet-files.ts'
import { base } from './shared/target.ts'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { parseCatalog } from './shared/bookmarks.ts'

export default defineConfig(({ command, mode, isPreview }) => {
  const fileName = 'data/bookmarks.json'
  const build = command === 'build'
  const config = build ? productionConfig(process.env) : mode === 'auth-test'
    ? { url:'https://isolated-example.supabase.co',key:'sb_publishable_test' } : null
  const source = build || isPreview ? fileName : 'tests/fixture-catalog.json'
  const read = () => JSON.stringify(parseCatalog(JSON.parse(readFileSync(source, 'utf8'))))
  return {
    base, root: 'src', publicDir: false, envDir: false as const,
    cacheDir: 'node_modules/.vite-' + mode + (process.env.P2_MODE==='owner' ? '-test' : ''),
    define: {
      __DEFECT_PET__: 'true',
      __HYPERBEAM__: 'true',
      __AUTH_CONFIG__: JSON.stringify(config),
    },
    // Vite 从 root（src）解析服务目录，保持 .local、管理文档与旧页在范围之外。
    server: { host: '127.0.0.1', fs: { allow: ['.', '../shared', '../node_modules'] } },
    build: { outDir: '../dist', emptyOutDir: true },
    plugins: [react(), tailwind(), {
      name: 'public-catalog',
      configResolved(resolved) {
        if (build && (resolved.base !== base || mode !== 'production' || !resolved.isProduction)) {
          throw Error('仅限正式模式和正式路径')
        }
      },
      configureServer(server) {
        read()
        server.middlewares.use(base + fileName, (_, res) => {
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Cache-Control', 'no-store')
          res.end(read())
        })
      },
      buildStart() {
        if (!build) return
        this.emitFile({ type: 'asset', fileName, source: read() })
        for (const name of petFiles.keys()) {
          this.emitFile({type:'asset',fileName:name,source:readFileSync('src/'+name)})
        }
      },
    }],
  }
})
