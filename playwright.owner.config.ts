process.env.P2_MODE = 'owner'
export default (await import('./playwright.config')).default
