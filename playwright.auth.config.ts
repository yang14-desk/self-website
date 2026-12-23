process.env.P2_MODE = 'auth'
process.env.SUPABASE_URL = 'https://isolated-example.supabase.co'
process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test'
export default (await import('./playwright.config')).default
