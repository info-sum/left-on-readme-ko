import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { defaultRoots } from '../src/logs/folders.ts'
import { readRetention } from '../src/logs/retention.ts'

function rootsWith(files: { claude?: string; gemini?: string }) {
  const home = mkdtempSync(join(tmpdir(), 'lor-'))
  const roots = defaultRoots({ CLAUDE_CONFIG_DIR: join(home, 'c'), GEMINI_CLI_HOME: home })

  for (const [agent, text] of Object.entries(files)) {
    const root = roots[agent as 'claude' | 'gemini']
    mkdirSync(root, { recursive: true })
    writeFileSync(join(root, 'settings.json'), text)
  }

  return roots
}

const gemini = (sessionRetention: object) => JSON.stringify({ general: { sessionRetention } })

test('without a setting, the documented default of 30 days applies', async () => {
  expect(await readRetention(rootsWith({}))).toEqual({ claude: 30, gemini: 30 })

  expect(await readRetention(rootsWith({ claude: '{}', gemini: '{"general":{}}' }))).toEqual({
    claude: 30,
    gemini: 30,
  })
})

test('a changed setting wins', async () => {
  const roots = rootsWith({
    claude: '{"cleanupPeriodDays": 365}',
    gemini: gemini({ maxAge: '4w' }),
  })

  expect(await readRetention(roots)).toEqual({ claude: 365, gemini: 28 })

  expect(await readRetention(rootsWith({ gemini: gemini({ enabled: false }) }))).toEqual({
    claude: 30,
  })
})

test('a file that we cannot read makes no claim', async () => {
  for (const text of ['{ // comment', 'null', '[]x', '{"cleanupPeriodDays": 0}']) {
    expect(await readRetention(rootsWith({ claude: text }))).toEqual({ gemini: 30 })
  }

  expect(await readRetention(rootsWith({ gemini: gemini({ maxAge: 'long' }) }))).toEqual({
    claude: 30,
  })
})
