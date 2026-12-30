import './utc.mjs'
import { buildApp } from './build-app.mjs'
import { buildSite } from './build-site.mjs'
import { bundleForBrowser } from './bundle.mjs'
import { DEFINE } from './project.mjs'

const app = await bundleForBrowser('web/chat/main.tsx', DEFINE)

await Promise.all([buildApp(app), buildSite(app)])
