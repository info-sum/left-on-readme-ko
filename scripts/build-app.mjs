import { chmodSync, copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { bundleForNode } from './bundle.mjs'
import { VERSION } from './project.mjs'

export async function buildApp(apps) {
  rmSync('dist', { recursive: true, force: true })
  mkdirSync('dist/assets', { recursive: true })

  for (const [name, { script, style }] of Object.entries(apps)) {
    writeFileSync(`dist/assets/${name}.js`, script)
    writeFileSync(`dist/assets/${name}.css`, style)
  }

  copyFileSync('skills/left-on-readme/SKILL.md', 'dist/assets/SKILL.md')
  copyFileSync('src/cli/start.js', 'dist/start.js')
  chmodSync('dist/start.js', 0o755)
  await bundleForNode('src/cli/main.ts', 'dist/cli.js', { APP_VERSION: JSON.stringify(VERSION) })
}
