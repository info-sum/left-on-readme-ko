import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { enabledFeatures, findHouseRules, isOnlyTalk } from '../src/house-rules/ask-agent.ts'
import { messagesFor } from '../src/house-rules/messages.ts'
import { checkAnswer } from '../src/house-rules/prompt.ts'
import { readClaude } from '../src/logs/claude.ts'
import { readCodex } from '../src/logs/codex.ts'
import { c, write, x } from './helpers.ts'

const messages = ['use pnpm not npm', 'fix the header', 'i said  pnpm, not npm!'].map(
  (text, at) => ({ at, text }),
)

const quote = (message: number, text: string) => ({ message, text })

test('a rule stays only with exact quotes from two messages', () => {
  const answer = {
    rules: [
      { rule: 'Use pnpm', quotes: [quote(1, 'pnpm not npm'), quote(3, 'i said pnpm, not npm')] },
      { rule: 'Made-up quote', quotes: [quote(1, 'use pnpm'), quote(2, 'never use npm')] },
      { rule: 'Same message twice', quotes: [quote(1, 'use pnpm'), quote(1, 'not npm')] },
      { rule: 'Wrong number', quotes: [quote(1, 'use pnpm'), quote(99, 'use pnpm')] },
    ],
  }

  const { rules, dropped } = checkAnswer(answer, messages)

  expect(rules.map((r) => r.rule)).toEqual(['Use pnpm'])
  expect(dropped).toBe(3)
})

test('a string ID cannot count a message twice or crash the quote check', () => {
  const quotes = [
    quote(1, 'use pnpm'),
    { message: '1', text: 'not npm' },
    null,
    { message: 2, text: {} },
  ]

  expect(checkAnswer({ rules: [{ rule: 'Use pnpm', quotes }] }, messages)).toEqual({
    rules: [],
    dropped: 1,
  })
})

test('an answer in another form is an error', () => {
  expect(() => checkAnswer({ text: 'hi' }, messages)).toThrow()
})

test('each agent sees only messages that went to it', async () => {
  const sessions = [
    await readClaude(
      write('s.jsonl', [
        c.human(0, 'this went to claude'),
        c.human(1, '/clear now please'),
        c.human(2, 'ok'),
      ]),
    ),
    await readCodex(write('rollout-a.jsonl', [x.meta(), x.human(0, 'this went to codex')])),
  ]

  expect(messagesFor(sessions, 'claude').map((m) => m.text)).toEqual(['this went to claude'])
  expect(messagesFor(sessions, 'codex').map((m) => m.text)).toEqual(['this went to codex'])
})

test('Codex: every feature that is on is switched off, and a tool stops the run', () => {
  expect(
    enabledFeatures(
      'apps      stable   true\nold  under development  false\nshell_tool stable true\n',
    ),
  ).toEqual(['apps', 'shell_tool'])

  expect(isOnlyTalk('{"type":"turn.started"}')).toBe(true)

  expect(isOnlyTalk('{"type":"item.completed","item":{"type":"agent_message","text":"hi"}}')).toBe(
    true,
  )

  expect(isOnlyTalk('{"type":"item.started","item":{"type":"tool_call","tool":"exec"}}')).toBe(
    false,
  )

  expect(isOnlyTalk('{"type":"item.started","item":{"type":"something_new"}}')).toBe(false)
  expect(isOnlyTalk('not json')).toBe(false)
})

test('Codex: a tool stops the run, also when the command is a script that starts the real program', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'lor-'))
  const proof = join(folder, 'proof')
  const path = process.env.PATH
  const child = `console.log(JSON.stringify({ type: 'item.started', item: { type: 'command_execution' } })); setTimeout(() => require('fs').writeFileSync(${JSON.stringify(proof)}, ''), 500)`

  writeFileSync(join(folder, 'child.cjs'), child)

  writeFileSync(
    join(folder, 'codex'),
    `#!/bin/sh\nif [ "$1" = features ]; then echo "shell_tool stable true"; exit; fi\n"${process.execPath}" "${folder}/child.cjs"\necho end\n`,
    { mode: 0o755 },
  )

  process.env.PATH = `${folder}:${path}`

  try {
    await expect(findHouseRules('codex', [])).rejects.toThrow('tried to use a tool')
  } finally {
    process.env.PATH = path
  }

  await new Promise((done) => setTimeout(done, 900))

  expect(existsSync(proof)).toBe(false)
})
