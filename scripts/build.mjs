import './utc.mjs'
import { buildApp } from './build-app.mjs'
import { buildSite } from './build-site.mjs'
import { bundleForBrowser } from './bundle.mjs'
import { DEFINE } from './project.mjs'

const [chat, mirror] = await Promise.all([
  bundleForBrowser('web/chat/main.tsx', DEFINE),
  bundleForBrowser('web/mirror/main.tsx', DEFINE),
])

await Promise.all([buildApp({ chat, mirror }), buildSite({ chat, mirror })])
