import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ComponentChildren, VNode } from 'preact'
import { afterEach, expect, test } from 'vitest'
import { yearLines } from '../src/cli/year-lines.ts'
import { isCommand, type Prompt, promptsOf, withoutMarks } from '../src/logs/typed-history.ts'
import { yearFacts, yearNumbers } from '../src/reports/facts.ts'
import { yearFor, yearOf } from '../src/reports/year.ts'
import { perAgent } from '../src/shared/agents.ts'
import { plural } from '../src/shared/format.ts'
import type { Event, Session } from '../src/shared/types.ts'
import { demoYear } from '../web/demo/year.ts'
import { scenesFor } from '../web/year/year-scenes.tsx'
import { titleText } from '../web/year/year-shots.ts'

const at = (month: number, day: number, hour = 12, minute = 0) =>
  new Date(2026, month - 1, day, hour, minute).getTime()

const say = (time: number, text = 'fix the login page', more: Partial<Prompt> = {}): Prompt => ({
  at: time,
  agent: 'claude',
  text,
  chat: String(time),
  ...more,
})

const NOW = at(12, 30)

const session = (id: string, events: Event[], more: Partial<Session> = {}): Session => ({
  id,
  agent: 'claude',
  surface: 'terminal',
  kind: 'main',
  skillsUsed: new Set(),
  events,
  badLines: 0,
  ...more,
})

const human = (time: number, text: string): Event => ({
  at: time,
  ref: { file: 'f', line: 1 },
  type: 'human',
  text,
  queued: false,
})

let folder: string | undefined

afterEach(async () => {
  if (folder) await rm(folder, { recursive: true })
  folder = undefined
})

async function rootsWith(files: Partial<Record<'claude' | 'codex', string>>) {
  folder = await mkdtemp(join(tmpdir(), 'year-'))

  for (const [agent, text] of Object.entries(files)) {
    await mkdir(join(folder, agent))
    await writeFile(join(folder, agent, 'history.jsonl'), text)
  }

  return perAgent((agent) => join(folder!, agent))
}

const lines = (...rows: object[]) => rows.map((r) => JSON.stringify(r)).join('\n')

test('a second log of a chat does not hide its folder', async () => {
  const roots = await rootsWith({
    codex: lines({ session_id: 'two', ts: at(2, 1) / 1000, text: 'hi codex' }),
  })

  const found = await promptsOf(roots, [
    session('two', [], { agent: 'codex', project: '/a/other' }),
    session('two', [], { agent: 'codex', project: undefined }),
  ])

  expect(found).toMatchObject([{ project: '/a/other' }])
})

test('reads both histories, and works without them', async () => {
  const roots = await rootsWith({
    claude: `${lines({ display: 'hello there', timestamp: at(3, 1), project: '/a/app', sessionId: 'one' })}\n{broken\n${lines({ display: '/compact', timestamp: at(3, 2) }, { display: '!ls', timestamp: at(3, 2) }, { display: ' ', timestamp: at(3, 2) })}`,
    codex: lines({ session_id: 'two', ts: at(2, 1) / 1000, text: 'hi codex' }),
  })

  expect(
    await promptsOf(roots, [session('two', [], { agent: 'codex', project: '/a/other' })]),
  ).toEqual([
    { at: at(2, 1), agent: 'codex', text: 'hi codex', chat: 'two', project: '/a/other' },
    { at: at(3, 1), agent: 'claude', text: 'hello there', chat: 'one', project: '/a/app' },
  ])

  expect(
    await promptsOf(
      perAgent(() => '/does/not/exist'),
      [],
    ),
  ).toEqual([])
})

test('a message in the history and in its session counts once, and a desktop chat is added', async () => {
  const roots = await rootsWith({
    claude: lines(
      { display: 'continue', timestamp: at(12, 1), sessionId: 'one' },
      { display: '[Pasted text #1 +20 lines] why?', timestamp: at(12, 2), sessionId: 'one' },
    ),
  })

  const found = await promptsOf(roots, [
    session('one', [
      human(at(12, 1) + 40, 'continue'),
      human(at(12, 2) - 90, 'a long paste\nwhy?'),
      human(at(12, 3), 'continue'),
    ]),
    session('desk', [human(at(12, 4), 'from the desktop app')], { surface: 'desktop' }),
    session('fork', [human(at(12, 4), 'from the desktop app')]),
    session('agent', [human(at(12, 5), 'not a person')], { kind: 'subagent' }),
  ])

  expect(found.map((p) => p.text)).toEqual([
    'continue',
    '[Pasted text #1 +20 lines] why?',
    'continue',
    'from the desktop app',
  ])
})

test('commands are not messages, and a dropped file is not a command', () => {
  expect(['/compact', '/review now', '!git status'].every(isCommand)).toBe(true)
  expect(['/Users/me/a.png what is this', 'fix /login', 'yes'].some(isCommand)).toBe(false)
  expect(withoutMarks('look [Image #2] at [Pasted text #1 +3 lines] this')).toBe('look   at   this')
})

test('counts days, streaks, and gaps', () => {
  const y = yearOf(
    [
      say(at(1, 1)),
      say(at(1, 2)),
      say(at(1, 3, 23, 59)),
      say(at(1, 10, 0, 1)),
      say(at(1, 10)),
      say(at(1, 11)),
    ],
    [],
    NOW,
  )!

  expect(y).toMatchObject({
    year: 2026,
    length: 365,
    today: 363,
    prompts: 6,
    active: 5,
    streak: { days: 3, from: 0, to: 2 },
    gap: { days: 6, from: 3, to: 8 },
    busiest: { day: 9, prompts: 2 },
  })

  expect(y.days.reduce((a, b) => a + b)).toBe(6)
  expect(y.late).toEqual({ prompts: 1, latest: at(1, 10, 0, 1) })
})

test('leaves out other years and the future', () => {
  const old = new Date(2025, 11, 31, 23, 59).getTime()
  expect(yearOf([say(old), say(at(1, 1, 0, 0)), say(NOW + 1)], [], NOW)!.prompts).toBe(1)
  expect(yearOf([say(old)], [], NOW)).toBeUndefined()
  expect(yearOf([say(old)], [], NOW, 2025)!.days.at(-1)).toBe(1)

  expect([
    yearFor(new Date(2027, 1, 28).getTime()),
    yearFor(new Date(2027, 2, 1).getTime()),
  ]).toEqual([2026, 2027])

  expect(
    yearOf([say(new Date(2028, 11, 31).getTime())], [], new Date(2029, 0, 1).getTime())!.length,
  ).toBe(366)
})

test('finds the months when you switched agents', () => {
  const month = (m: number, claude: number, codex: number) => [
    ...Array.from({ length: claude }, (_, i) => say(at(m, 5, 12, i))),
    ...Array.from({ length: codex }, (_, i) => say(at(m, 6, 12, i), 'x', { agent: 'codex' })),
  ]

  const y = yearOf(
    [...month(1, 2, 20), ...month(2, 3, 12), ...month(3, 0, 4), ...month(4, 15, 1)],
    [],
    NOW,
  )!

  expect(y.eras).toEqual([
    { agent: 'codex', from: 0, to: 1, prompts: 32 },
    { agent: 'claude', from: 3, to: 3, prompts: 15 },
  ])

  expect(y.agents[y.main[4]!]!.agent).toBe('claude')
  expect(y.main[0]).toBe(-1)
})

test('counts how you write', () => {
  const texts = [
    'Yes!',
    'yes',
    'please stop doing that',
    'No, the other one',
    'why?',
    "You're wrong",
    'x '.repeat(1500),
    'wtf',
  ]

  const { said, words } = yearOf(
    texts.map((t, i) => say(at(5, 1, 12, i), t)),
    [],
    NOW,
  )!

  expect(said).toMatchObject({
    checked: 7,
    nice: 1,
    swear: 1,
    questions: 1,
    goAheads: 2,
    corrections: 1,
    repeated: [{ text: 'yes', count: 2 }],
  })

  expect(words).toBe(14)
})

test('groups projects by folder, with worktrees, and finds the ones you left', () => {
  const many = (project: string, month: number) =>
    Array.from({ length: 15 }, (_, i) => say(at(month, 1, 12, i), 'x', { project }))

  const { projects } = yearOf(
    [
      ...many('/a/app', 11),
      ...many('/a/app/.claude/worktrees/fix', 12),
      ...many('/b/app/', 3),
      say(at(4, 1)),
    ],
    [],
    NOW,
  )!

  expect(projects.count).toBe(2)
  expect(projects.top[0]).toMatchObject({ name: 'app', prompts: 30, days: 2 })
  expect(projects.left).toEqual([expect.objectContaining({ prompts: 15, last: 59 })])
})

test('a habit is the same request in three chats, and secrets never become one', () => {
  const chats = (text: string) => [1, 2, 3].map((d) => say(at(6, d), text))

  const y = yearOf(
    [
      ...chats('Please run the tests'),
      ...chats('Use tabs in every file.'),
      ...chats('Use token abc for this'),
      say(at(6, 1), 'Keep the old name', { chat: 'one' }),
      say(at(6, 2), 'Keep the old name', { chat: 'one' }),
    ],
    [],
    NOW,
  )!

  expect(y.habits.map((h) => [h.rule, h.chats, h.known])).toEqual([
    ['Run the tests and report any failures.', 3, true],
    ['Use tabs in every file.', 3, false],
  ])
})

test('counts how often the agent agreed, once for each copy', () => {
  const end = (time: number, lastText: string): Event => ({
    at: time,
    ref: { file: 'f', line: 2 },
    type: 'turn_end',
    lastText,
  })

  const chat = session('one', [
    end(at(12, 1), "You're absolutely right. Fixed."),
    end(at(12, 2), 'Is the right button blue?'),
  ])

  expect(yearOf([say(at(12, 1))], [chat, chat], NOW)!.flattery).toEqual({
    count: 1,
    since: at(12, 1),
  })
})

test('no text of a message and no project name can reach a video', () => {
  const secret = 'zebra-secret'

  const y = yearOf(
    [1, 2, 3].flatMap((d) => [
      say(at(6, d), `use ${secret} for everything`, { project: `/x/${secret}` }),
      say(at(6, d, 13), secret, { project: `/x/${secret}` }),
    ]),
    [],
    NOW,
  )!

  expect(JSON.stringify(y)).toContain(secret)
  expect(JSON.stringify(yearFacts(y))).not.toContain(secret)
  expect(JSON.stringify(yearNumbers(y))).not.toContain(secret)
  expect(yearNumbers(y).busiestDay.date).toMatch(new RegExp(`^${y.year}-\\d\\d-\\d\\d$`))
})

test('the demo has something for every scene', () => {
  const y = demoYear()
  expect(y.eras.length).toBeGreaterThan(2)
  expect(y.habits.length).toBeGreaterThan(2)
  expect(y.projects.left.length).toBeGreaterThan(0)
  expect(y.gap!.days).toBeGreaterThan(9)
})

test('the terminal shows the year in words, and says why it is longer than the chats', () => {
  const y = demoYear()
  const [total, busiest, , source] = yearLines(y)

  expect(total).toBe(`Your 2026: ${plural(y.prompts, 'message')} on ${y.active} days.`)

  const most = Math.max(...y.months.map(({ prompts }) => prompts))
  expect(busiest).toContain(`with ${plural(most, 'message')}`)
  expect(source).toContain('separate list of what you typed')
  expect(yearLines({ ...y, partial: y.agents.map(({ agent }) => agent) })).toHaveLength(3)
})

test('a fork does not count the messages that it copied', async () => {
  const roots = await rootsWith({
    claude: lines(
      ...[1, 2, 3].map((d) => ({ display: `step ${d}`, timestamp: at(4, d), sessionId: 'z' })),
    ),
  })

  const copied = [1, 2, 3].map((d) => human(at(4, d) + 20, `step ${d}`))

  const found = await promptsOf(roots, [
    session('a-fork', [...copied, human(at(4, 4), 'one more')]),
    session('z', copied),
  ])

  expect(found.map((p) => p.text)).toEqual(['step 1', 'step 2', 'step 3', 'one more'])
})

test('a list that cannot be read is reported, and the rest still counts', async () => {
  const roots = await rootsWith({
    codex: lines({ session_id: 'two', ts: at(2, 1) / 1000, text: 'hi codex' }),
  })

  const failed: { file: string; reason: string }[] = []

  await mkdir(join(roots.claude, 'history.jsonl'), { recursive: true })

  expect((await promptsOf(roots, [], failed)).map((p) => p.text)).toEqual(['hi codex'])
  expect(failed.map((f) => f.file)).toEqual([join(roots.claude, 'history.jsonl')])
})

test('the price counts only this year, with subagents', () => {
  const use = (id: string, time: number) => ({
    id,
    at: time,
    model: 'gpt-5.5',
    input: 100_000,
    output: 0,
    read: 100_000,
  })

  const old = new Date(2025, 4, 1).getTime()
  const chat = (id: string, time: number) =>
    session(id, [human(time, id)], { agent: 'codex', usage: [use(id, time)] })

  const y = yearOf(
    [say(at(5, 1))],
    [
      chat('old', old),
      chat('new', at(5, 1)),
      session('sub', [], { kind: 'subagent', usage: [use('x', at(5, 1))] }),
    ],
    NOW,
  )!

  expect(y.price).toMatchObject({ tokens: 400_000, cached: 200_000, since: at(5, 1) })
  expect(y.price!.usd).toBeCloseTo(1.1)
})

test('a folder that you came back to later is not left', () => {
  const old = Array.from({ length: 20 }, (_, i) => ({
    ...say(new Date(2025, 9, 1, 9, i).getTime()),
    project: '/w/a',
  }))

  expect(yearOf(old, [], NOW, 2025)!.projects.left).toHaveLength(1)

  expect(
    yearOf([...old, say(at(3, 1), 'back', { project: '/w/a/' })], [], NOW, 2025)!.projects.left,
  ).toEqual([])
})

function textOf(node: ComponentChildren): string {
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (!node || typeof node !== 'object') return ''

  const { type, props } = node as VNode<{ children?: ComponentChildren }>
  if (typeof type === 'function') {
    return textOf((type as (props: object) => ComponentChildren)(props))
  }

  return textOf(props.children)
}

function told(prompts: Prompt[], areNamesShown = false): Record<string, string> {
  const year = yearOf(prompts, [], NOW)!
  const scenes = scenesFor({ year, areNamesShown, share: null, plans: null })

  return Object.fromEntries(
    scenes.map(({ id, title, body, note = '' }) => [
      id,
      `${titleText(title)} ${textOf(body)} ${note}`,
    ]),
  )
}

test('the scenes say what is missing', () => {
  const saved = [1, 2].map((d) => say(at(6, d), 'hello there', { agent: 'gemini', saved: true }))

  expect(told(saved).cover).toMatch(
    /남아 있는 기록입니다.*Gemini CLI.*Gemini CLI의 경우 저장된 대화만 집계했어요/,
  )

  expect(told([say(at(6, 1))]).cover).toMatch(/남아 있는 기록입니다.*Claude Code/)

  const mixed = [
    ...Array.from({ length: 90 }, (_, i) => say(at(6, 1, 12, i % 60), 'go', { agent: 'codex' })),
    ...[1, 2].flatMap((d) =>
      [1, 2, 3, 4, 5].map((h) => say(at(6, d, 12 + h), 'go', { project: `/w/${d}` })),
    ),
  ]

  expect(told(mixed).folders).toContain('폴더를 확인할 수 있는 메시지 중 50%')
  expect(told(mixed).agents).toContain('도구별로 보낸 메시지 수를 비교했어요.')
})

test('two agents without a busy month have no main agent, and no change of it', () => {
  const few = [1, 2, 3].map((d) => say(at(6, d), 'hello', { agent: d > 1 ? 'codex' : 'claude' }))
  expect(told(few).agents).toMatch(/^가장 자주 쓴 도구 Codex.*메시지 2개.*메시지 1개/s)
})

test('a repeated message that could be private stays hidden until you ask', () => {
  const same = Array.from({ length: 12 }, (_, i) => say(at(3, 1 + i), 'Run it on zebra'))
  expect(told(same).again).not.toContain('zebra')
  expect(told(same, true).again).toContain('run it on zebra')
})

test('friendly words are not a no, and a year without words has no scene for them', () => {
  expect(
    yearOf(
      ['No problem', 'no worries', 'No, wait', 'nope'].map((t, i) => say(at(5, 1, 12, i), t)),
      [],
      NOW,
    )!.said.corrections,
  ).toBe(2)

  expect(told([say(at(5, 1), '👍')]).words).toBeUndefined()
  expect(told([say(at(5, 1), 'hello')]).words).toContain('직접 입력한 단어 수 1 개')
})

test('한국어 반복 문구도 직접 열기 전에는 화면에 표시하지 않는다', () => {
  const same = Array.from({ length: 12 }, (_, i) => say(at(3, 1 + i), '푸시해줘'))
  expect(told(same).again).not.toContain('푸시해줘')
  expect(told(same, true).again).toContain('푸시해줘')
  expect(told(same).days).toContain('메시지 12개')
})
