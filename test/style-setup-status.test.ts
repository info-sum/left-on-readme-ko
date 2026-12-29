import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { readClaude } from '../src/logs/claude.ts'
import { readCodex } from '../src/logs/codex.ts'
import { installedSkills, measureSetup } from '../src/metrics/setup.ts'
import { measureStyle } from '../src/metrics/style.ts'
import { perAgent } from '../src/shared/agents.ts'
import { chooseStatus } from '../src/shared/labels.ts'
import { c, T0, write, x } from './helpers.ts'

const style = async (texts: string[], zone = 'UTC') =>
  measureStyle(
    [
      await readClaude(
        write(
          'a.jsonl',
          texts.map((t, i) => c.human(i, t)),
        ),
      ),
    ],
    zone,
  )

test('repeated messages ignore case, spaces, punctuation, and emoji', async () => {
  const s = await style([
    'Continue',
    'continue!!',
    ' continue 🙏',
    'yes',
    'да',
    'Да.',
    '/clear',
    '/clear',
  ])

  expect(s.repeated).toEqual([
    { text: 'continue', count: 3 },
    { text: 'да', count: 2 },
  ])
})

test('word lists match whole words, once per message', async () => {
  const s = await style([
    'wtf wtf',
    'Shitake is fine',
    'please, PLEASE',
    'I don’t understand',
    'displease',
    'party',
  ])

  expect([s.words.swear.length, s.words.nice.length, s.words.confused.length]).toEqual([1, 1, 1])
})

test('word lists leave out addresses, files, and names in code', async () => {
  const s = await style([
    'deploy api.example.wtf',
    'style .please-wait',
    'read thanks.md',
    'set PLEASE_WAIT',
    'wtf...why',
    'done.thanks',
    'for fucks sake',
    'yes please.',
  ])

  expect([s.words.swear.length, s.words.nice.length]).toEqual([2, 1])
})

test('confusion has more than one form', async () => {
  const s = await style([
    'I do not understand',
    'i dont get it',
    'Im confused',
    'What do you mean?',
    'the user does not understand',
    'confused deputy problem',
  ])

  expect(s.words.confused.length).toBe(4)
})

test('Chinese and Japanese have words, too', async () => {
  expect(
    (await style(['继续实作这个功能', 'fix これは bug', 'three short words'])).lengths,
  ).toEqual([4, 4, 3])
})

test('word lists skip code, quotes, pasted blocks, and very long messages', async () => {
  const s = await style([
    'look\n```\nwtf\n```',
    '> thanks\nno',
    '<pasted_content id="1">shit</pasted_content id="1">',
    `wtf ${'a'.repeat(2000)}`,
  ])

  expect([s.words.swear.length, s.words.nice.length, s.messages]).toEqual([0, 0, 4])
})

test('hours use the given time zone', async () => {
  expect((await style(['a'], 'UTC')).hours[10]).toBe(1)
  expect((await style(['a'], 'Asia/Kolkata')).hours[15]).toBe(1)
})

test('Codex text excludes the file list added by the app', async () => {
  const s = await readCodex(
    write('rollout-a.jsonl', [
      x.meta(),
      x.human(1, '# Files mentioned by the user:\n\nwtf.txt\n\n## My request for Codex:\ncontinue'),
    ]),
  )

  expect(s.events[0]).toMatchObject({ type: 'human', text: 'continue' })
})

test('Codex question forms keep the answer and drop the question', async () => {
  const form = JSON.stringify([
    { questionItemId: '1', question: 'Please choose', answer: 'the blue one' },
  ])

  const s = await readCodex(
    write('rollout-a.jsonl', [
      x.meta(),
      x.human(1, `<send_user_message_question_reply>${form}</send_user_message_question_reply>`),
    ]),
  )

  expect(s.events[0]).toMatchObject({ type: 'human', text: 'the blue one' })
})

test('skills: every route counts, and new skills are separate', async () => {
  const root = mkdtempSync(join(tmpdir(), 'lor-skills-'))

  for (const n of ['tool', 'typed', 'file', 'sub', 'idle', 'fresh']) {
    mkdirSync(join(root, 'skills', n), { recursive: true })
    writeFileSync(join(root, 'skills', n, 'SKILL.md'), '')
  }

  const skills = (
    await installedSkills(perAgent((agent) => (agent === 'claude' ? root : join(root, 'none'))))
  ).map((s) => ({ ...s, addedAt: s.name === 'fresh' ? T0 + 5000 : T0 - 5000 }))

  const main = await readClaude(
    write('a.jsonl', [
      c.human(0, '<command-name>/typed</command-name>'),
      c.tool(1, 'Skill', { skill: 'tool' }),
      c.tool(1, 'Skill', { skill: 'plugin:idle' }),
      c.tool(2, 'Bash', { command: 'cat ~/.claude/skills/file/SKILL.md' }),
    ]),
  )

  const sub = await readClaude(
    write('agent-1.jsonl', [c.tool(1, 'Skill', { skill: 'sub' }, { isSidechain: true })]),
  )

  const setup = measureSetup([main, sub], skills).claude

  expect(setup.used.map((s) => s.name).sort()).toEqual(['file', 'sub', 'tool', 'typed'])
  expect(setup.notSeen.map((s) => s.name)).toEqual(['idle'])
  expect(setup.recent.map((s) => s.name)).toEqual(['fresh'])
})

test('status: types and their limits', () => {
  const base = {
    messages: 100,
    replies: 50,
    medianReplyMs: 10 * 60_000,
    conversations: 20,
    finished: 20,
    nice: 0,
    swears: 0,
    confused: 0,
    late: 0,
    leftOnRead: 0,
    fights: 0,
    topRepeat: 0,
    words: 14,
  }

  const of = (o: object) => chooseStatus({ ...base, ...o })

  expect(of({ messages: 19 }).type).toBe('Just met')
  expect(of({ replies: 4 }).type).toBe('Just met')
  expect(of({}).type).toBe('Low drama')
  expect(of({ nice: 6 }).type).toBe('Sweet talker')
  expect(of({ nice: 5 }).type).toBe('Low drama')
  expect(of({ swears: 2 }).type).toBe('Low drama')
  expect(of({ swears: 3 }).type).toBe('Hot-headed')
  expect(of({ late: 15 }).type).toBe('Night owl')
  expect(of({ late: 15, nice: 20 }).type).toBe('Sweet talker')
  expect(of({ leftOnRead: 3 }).type).toBe('Ghost')
  expect(of({ fights: 30 }).type).toBe('Control freak')

  // Half of the people in real logs do this, so it says nothing.
  expect(of({ fights: 10 }).type).toBe('Low drama')
  expect(of({ topRepeat: 6 }).type).toBe('Broken record')
  expect(of({ confused: 3 }).type).toBe('Mixed signals')
  expect(of({ words: 8 }).type).toBe('Dry texter')
  expect(of({ words: 20 }).type).toBe('Oversharer')

  // An exact tie goes to the first in the list.
  expect(of({ messages: 139, nice: 18, confused: 3 }).type).toBe('Sweet talker')
})
