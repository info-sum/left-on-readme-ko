import { buildApp } from './build-app.mjs'
import { bundleForBrowser } from './bundle.mjs'
import { DEFINE } from './project.mjs'

await buildApp(await bundleForBrowser('web/chat/main.tsx', DEFINE))
