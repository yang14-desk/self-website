import { defineConfig } from '@playwright/test'

const mode = process.env.P2_MODE
const port = mode === 'owner' ? 5186 : mode === 'auth' ? 5187 : 4183
const baseURL = 'http://127.0.0.1:' + port + '/self-website/'
export default defineConfig({
  testDir: 'tests', workers: 1,
  testMatch: mode==='auth'?['**/auth.spec.ts','**/workflow.spec.ts']:mode?['**/owner.spec.ts','**/pet.owner.spec.ts']:'**/public.spec.ts',
  use: { baseURL, channel: process.platform === 'win32' ? 'msedge' : undefined,
    viewport: { width: 1366, height: 768 }, serviceWorkers: 'block' },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js ' + (mode === 'owner' ? '--mode owner' : mode === 'auth' ? '--mode auth-test' : 'preview') + ' --port ' + port + ' --strictPort', url: baseURL,
  },
})
