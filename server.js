import { startServer } from './server/index.js'

startServer({ apiOnly: process.argv.includes('--api-only') })
