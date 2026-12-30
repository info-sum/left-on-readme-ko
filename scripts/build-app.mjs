import { chmodSync, copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { bundleForNode } from './bundle.mjs'
import { VERSION } from './project.mjs'

export async function buildApp({ script, style }) {
  rmSync('dist', { recursive: true, force: true })
  mkdirSync('dist/assets', { recursive: true })

  writeFileSync('dist/assets/chat.js', script)
  writeFileSync('dist/assets/chat.css', style)
  copyFileSync('src/cli/start.js', 'dist/start.js')
  chmodSync('dist/start.js', 0o755)
  await bundleForNode('src/cli/main.ts', 'dist/cli.js', { APP_VERSION: JSON.stringify(VERSION) })
}
