/**
 * Draws assets/og.png, the picture that other websites show for a link, in the look of the website.
 * Run it again when the example, the title, or the character changes:
 *
 *   CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node assets/og.mjs
 *
 * It needs Chrome, Chromium, or chrome-headless-shell, and nothing else. It starts a
 * browser of its own, without a window and with an
 * empty profile. On a Mac with a sleeping screen, only chrome-headless-shell works.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bundleForBrowser, loadComponent } from '../scripts/bundle.mjs'
import { DEFINE } from '../scripts/project.mjs'

const FLAGS = [
  '--headless',
  '--no-first-run',
  '--use-mock-keychain',
  '--disable-gpu',
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  '--virtual-time-budget=1000',
  '--window-size=1200,630',
]

const chrome = process.env.CHROME

if (!chrome) {
  console.error('Set CHROME to the program file of Chrome or Chromium.')
  process.exit(1)
}

const { og } = await loadComponent('web/site/og.tsx', DEFINE)
const { style } = await bundleForBrowser('web/site/styles/og.css')

const folder = mkdtempSync(join(tmpdir(), 'left-on-readme-og-'))

try {
  const page = join(folder, 'og.html')
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>${style}</style>${og()}`)

  const output = join(process.cwd(), 'assets/og.png')
  const args = [`--user-data-dir=${folder}/profile`, `--screenshot=${output}`, `file://${page}`]

  execFileSync(chrome, [...FLAGS, ...args], { stdio: 'ignore', timeout: 60_000 })
} finally {
  rmSync(folder, { recursive: true, force: true })
}

console.log('Wrote assets/og.png')
