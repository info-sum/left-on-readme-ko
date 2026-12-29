import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { readClaude } from '../src/logs/claude.ts'
import { readCodex } from '../src/logs/codex.ts'
import { recordTokens } from '../src/logs/opencode-answer.ts'
import { billsOf } from '../src/metrics/bill.ts'
import { billFacts, billNumbers } from '../src/reports/facts.ts'
import type { Session, Usage } from '../src/shared/types.ts'
import { billPost } from '../web/bill/bill-card.ts'
import { serverName } from '../web/bill/server-name.ts'
import { billQuestions } from '../web/chat/answers/bill.tsx'
import type { Ctx } from '../web/drawing/canvas.ts'
import { c, T0, write, x } from './helpers.ts'

const MINUTE = 60_000
const NOW = T0 + 60 * MINUTE

/** An answer of Opus 5.6 with 1,000 fresh tokens costs $0.004. */
const answer = (id: string, minute: number, extra: Partial<Usage> = {}): Usage => ({
  id,
  at: T0 + minute * MINUTE,
  model: 'claude-opus-5-6',
  input: 1000,
  output: 0,
  read: 0,
  ...extra,
})

/** An agent that saves a step in each of these minutes. */
const session = (id: string, steps: number[], extra: Partial<Session> = {}): Session => ({
  id,
  agent: 'claude',
  kind: 'main',
  surface: 'terminal',
  project: '/work/SECRET-app',
  badLines: 0,
  skillsUsed: new Set(),
  events: steps.map((minute, line) => ({
    type: 'agent',
    at: T0 + minute * MINUTE,
    ref: { file: id, line },
  })),
  ...extra,
})

const subagent = (id: string, parent: string, steps: number[], extra: Partial<Session> = {}) =>
  session(id, steps, { kind: 'subagent', parent, ...extra })

const billOf = (sessions: Session[]) => billsOf(sessions, NOW)!.all

test('the bill has the main chats, the subagents, and the automated runs, and each answer once', () => {
  const usage = [answer('msg_0123456789abcdef', 1)]

  const bill = billOf([
    session('chat', [1], { usage }),
    session('copy', [1], { usage }),
    subagent('worker', 'chat', [2], { usage: [answer('msg_worker3456789', 2)] }),
    session('script', [3], { kind: 'automatic', usage: [answer('msg_script3456789', 3)] }),
    session('odd', [4], { unreadable: 'x', usage: [answer('msg_odd3456789abc', 4)] }),
  ])

  expect(bill.total).toMatchObject({ tokens: 4000, priced: 4000, cached: 0 })
  expect(bill.total.usd).toBeCloseTo(0.016)
  expect(bill.subagents).toMatchObject({ tokens: 1000 })

  // The chat pays for its subagent, and a script is not a chat.
  expect(bill.chats[0]).toMatchObject({ tokens: 2000, open: 'claude --resume chat' })
  expect(bill.chats.map(({ open }) => open)).not.toContain('claude --resume script')
})

test('ids that say nothing outside their chat are not copies', () => {
  const usage = [answer('line:3', 1), answer('at:1796112000000', 1)]
  const calls = [{ id: 'call_0', server: 'docs' }]

  const bill = billOf([
    session('a', [1], { usage, calls }),
    session('b', [1], { usage, calls }),
    session('b', [1], { usage, calls }),
  ])

  expect(bill.total.tokens).toBe(4000)
  expect(bill.servers).toEqual([{ name: 'docs', count: 2 }])
})

test('only the last 365 days count, and a model without a price is not free', () => {
  const day = 24 * 60

  const bill = billOf([
    session('old', [-366 * day], { usage: [answer('old-answer-123456', -366 * day)] }),
    session('future', [90], { usage: [answer('future-answer-12345', 90)] }),
    session('new', [0], { usage: [answer('new-answer-1234567', 0, { model: 'unknown' })] }),
  ])

  expect(bill.total).toEqual({ tokens: 1000, cached: 0, priced: 0, usd: 0 })
  expect(bill.since).toBe(T0)
  expect(billsOf([session('empty', [1])], NOW)).toBeUndefined()
  expect(billsOf([], NOW)).toBeUndefined()
})

test('a long context is more than 200,000 tokens before the answer', () => {
  const bill = billOf([
    session('a', [1], {
      usage: [
        answer('short-1234567890', 1, { input: 0, read: 200_000, output: 9000 }),
        answer('long-12345678901', 1, { input: 1, read: 200_000 }),
      ],
    }),
  ])

  expect(bill.long.tokens).toBe(200_001)
})

test('a copied chat has the same steps, but only one agent worked', () => {
  const human = { type: 'human', text: 'go', queued: false, at: T0, ref: { file: '', line: 0 } }

  const chat = (id: string, steps: number[]) => {
    const { events, ...rest } = session(id, steps)
    return { ...rest, events: [human as Session['events'][number], ...events] }
  }

  const { crew } = billOf([
    { ...chat('first', [1, 2, 3]), calls: [{ id: '1' }] },
    // The fork goes on after the copy.
    chat('fork', [1, 2, 3, 4]),
    subagent('worker', 'first', [2, 3]),
    subagent('worker', 'fork', [2, 3]),
  ])

  expect(crew).toMatchObject({ subagents: 1, chats: 1, mostInChat: 1, peak: 2 })
  expect(crew).toMatchObject({ workMs: 5 * MINUTE, clockMs: 4 * MINUTE })
})

test('subagents of a deleted chat still belong to one chat', () => {
  const { crew } = billOf([
    { ...subagent('a', 'deleted', [1]), calls: [{ id: '1' }] },
    subagent('b', 'deleted', [2]),
    subagent('c', 'b', [3]),
  ])

  expect(crew).toMatchObject({ subagents: 3, chats: 1, mostInChat: 3 })
})

test('a subagent counts when its log only has tokens', () => {
  const onlyTokens = { ...subagent('a', 'main', []), usage: [answer('msg_only3456789', 1)] }
  const { crew } = billOf([session('main', [1]), onlyTokens])
  expect(crew.subagents).toBe(1)
})

test('work after the end of the year does not count', () => {
  const { crew } = billOf([{ ...session('live', [58, 60, 62]), calls: [{ id: '1' }] }])
  expect(crew).toMatchObject({ peak: 1, workMs: 2 * MINUTE })
})

test('agents work at the same time only while their steps are close', () => {
  const end = (minute: number) =>
    ({
      type: 'turn_end',
      lastText: '',
      at: T0 + minute * MINUTE,
      ref: { file: '', line: 9 },
    }) as const

  const main = session('main', [0, 1, 2, 3, 4, 5, 6])

  const { crew } = billOf([
    { ...main, calls: [{ id: '1' }] },
    subagent('a', 'main', [1, 2, 3]),
    subagent('b', 'a', [2, 3, 4]),
    // It starts when the second one stops, so they never work together.
    subagent('c', 'main', [4, 5]),
    // A pause of 6 minutes is not work.
    subagent('d', 'main', [0, 6]),
    // The app started this one for itself.
    subagent('e', 'main', [1, 2, 3], { isHelper: true }),
    // Between an answer and the next message, the agent waits.
    session('waiting', [], { events: [end(2), { ...end(3), type: 'agent' }] }),
  ])

  expect(crew).toMatchObject({
    subagents: 4,
    chats: 1,
    mostInChat: 4,
    peak: 3,
    peakAt: T0 + 2 * MINUTE,
    workMs: 11 * MINUTE,
    clockMs: 6 * MINUTE,
  })
})

test('parents that point at each other do not stop the count', () => {
  const bill = billOf([
    subagent('a', 'b', [1], { usage: [answer('aaaaaaaaaaaaaaaa', 1)] }),
    subagent('b', 'a', [1], { usage: [answer('bbbbbbbbbbbbbbbb', 1)] }),
    subagent('c', 'gone', [1], { usage: [answer('cccccccccccccccc', 1)] }),
  ])

  expect(bill.total.tokens).toBe(3000)
  expect(bill.chats).toEqual([])
})

test('a month without use is a gap in the chart', () => {
  const at = (month: number) => (new Date(2026, month, 15).getTime() - T0) / MINUTE

  const bill = billOf([
    session('a', [at(8), at(10)], {
      usage: [answer('aaaaaaaaaaaaaaaa', at(8)), answer('bbbbbbbbbbbbbbbb', at(10))],
    }),
  ])

  expect(bill.months.map(({ name, tokens }) => [name, tokens])).toEqual([
    ['2026-09', 1000],
    ['2026-10', 0],
    ['2026-11', 1000],
  ])
})

test('Claude Code: the folder names the parent, and the log names the servers that nobody called', async () => {
  const project = join(mkdtempSync(join(tmpdir(), 'lor-')), 'projects', '-p')
  const folder = join(project, 'parent-id', 'subagents')

  mkdirSync(folder, { recursive: true })

  const lines = (...records: object[]) => records.map((record) => JSON.stringify(record)).join('\n')

  // Claude Code does not mark who wrote the task of a subagent. Its work starts there.
  const { origin: _, ...unmarked } = c.human(0, 'Find the bug')

  writeFileSync(join(folder, 'agent-a1.jsonl'), lines(unmarked, c.end(2, 'done')))

  const tools = {
    type: 'deferred_tools_delta',
    addedNames: ['WebSearch', 'mcp__docs__search', 'mcp__idle__a', 'mcp__idle__b', 7],
  }

  const { version, cwd, sessionId, entrypoint } = c.auto(0)
  const attachment = { attachment: tools, type: 'attachment', timestamp: c.auto(0).timestamp }

  writeFileSync(
    join(project, 'parent-id.jsonl'),
    lines(
      c.human(0, 'hi'),
      { parentUuid: null, isSidechain: false, ...attachment, entrypoint, cwd, sessionId, version },
      c.use(1, 'toolu_0123456789abcdef', 'mcp__docs__search'),
      c.end(2, 'ok'),
    ),
  )

  const parent = await readClaude(join(project, 'parent-id.jsonl'))
  const worker = await readClaude(join(folder, 'agent-a1.jsonl'))

  expect(worker).toMatchObject({ kind: 'subagent', parent: 'parent-id' })
  expect(parent.parent).toBeUndefined()

  const bill = billOf([parent, worker])
  expect(bill.servers).toEqual([{ name: 'docs', count: 1 }])
  expect(bill.idle).toEqual([{ name: 'idle', count: 1 }])
  expect(bill.crew).toMatchObject({ subagents: 1, chats: 1, peak: 2, workMs: 4000 })
})

test('Codex: a thread that continues the totals of its parent pays only for its own answers', async () => {
  const count = (seconds: number, total: number, last?: number) => ({
    timestamp: new Date(T0 + seconds * 1000).toISOString(),
    type: 'event_msg',
    payload: {
      type: 'token_count',
      info: {
        total_token_usage: { input_tokens: total, output_tokens: 10, total_tokens: total + 10 },
        last_token_usage: last && {
          input_tokens: last,
          output_tokens: 10,
          total_tokens: last + 10,
        },
      },
    },
  })

  const tokens = ({ usage = [] }: Session) => usage.map(({ input, output }) => input + output)
  const spawn = { subagent: { thread_spawn: { parent_thread_id: 'parent', depth: 1 } } }
  const read = (source: unknown, ...counts: object[]) =>
    readCodex(write('rollout-a.jsonl', [x.meta(source), x.start(0), ...counts]))

  const worker = await read(spawn, count(1, 254_000_000, 5000), count(2, 254_003_000, 3000))

  expect(worker).toMatchObject({ kind: 'subagent', parent: 'parent', isHelper: false })
  expect(tokens(worker)).toEqual([5010, 3000])

  // Older logs do not have the last answer.
  expect(tokens(await read('cli', count(1, 700), count(2, 900)))).toEqual([710, 200])

  const guard = await read({ subagent: { other: 'guardian' } }, count(1, 700, 700))
  expect(guard).toMatchObject({ kind: 'subagent', isHelper: true })
  expect(await read({ subagent: 'review' }, count(1, 700, 700))).toMatchObject({ isHelper: false })
})

const PRIVATE = billsOf(
  [
    session('main', [0, 1, 2], {
      calls: [{ id: '1', server: 'SECRET-server' }],
      servers: new Set(['SECRET-idle']),
      usage: [
        answer('aaaaaaaaaaaaaaaa', 1, { model: 'SECRET-model', read: 5000 }),
        answer('bbbbbbbbbbbbbbbb', 1),
      ],
    }),
    subagent('worker', 'main', [0, 1, 2], { usage: [answer('cccccccccccccccc', 1)] }),
  ],
  NOW,
)!

test('no name of a project, a model or a server leaves the page', () => {
  vi.stubGlobal('SITE', 'https://example.com/')

  const words: string[] = []

  const ctx = new Proxy({} as Record<PropertyKey, unknown>, {
    get: (target, key) => {
      if (key === 'measureText') return () => ({ width: 10 })
      if (key === 'fillText') return (text: string) => words.push(text)

      return Reflect.get(target, key) ?? (() => {})
    },
    set: Reflect.set,
  }) as unknown as Ctx

  const post = billPost(billFacts(PRIVATE))

  post.drawCard(ctx)

  const shared = [words, post.words, JSON.stringify(billNumbers(PRIVATE))].join('\n')
  expect(shared).toContain('up to 2')
  expect(shared).toContain('1 subagent')
  expect(shared).not.toMatch(/SECRET|undefined|NaN|\b1 subagents/)
  expect(post.words.length).toBeLessThan(250)

  vi.unstubAllGlobals()
})

test('the chat asks about the bill only when there is something to tell', () => {
  const ids = (sessions: Session[]) =>
    billQuestions({ bill: billOf(sessions), we: 'I' }).map(({ id }) => id)

  expect(billQuestions({ bill: PRIVATE.all, we: 'I' }).map(({ id }) => id)).toEqual([
    'price',
    'crew',
    'servers',
  ])

  expect(ids([session('a', [1], { calls: [{ id: '1' }] })])).toEqual([])
})

test('a server has the name that a person knows', () => {
  expect(serverName('claude_ai_Google_Drive')).toBe('Google Drive (claude.ai)')
  expect(serverName('plugin_design_figma')).toBe('figma (design plugin)')
  expect(serverName('plugin_figma_figma')).toBe('figma (plugin)')
  expect(serverName('product-hunt')).toBe('product-hunt')
})

test('every agent has its own dates', () => {
  const old = session('old', [0, 1], { agent: 'codex', usage: [answer('dddddddddddddddd', 0)] })

  const bills = billsOf(
    [old, session('new', [5, 6], { usage: [answer('eeeeeeeeeeeeeeee', 5)] })],
    NOW,
  )!

  const { agents, since } = billFacts(bills)
  const [claude, codex] = ['claude', 'codex'].map((id) => agents.find(({ agent }) => agent === id)!)

  expect(codex!.since).toBe(since)
  expect(claude!.since).toBeGreaterThan(codex!.since)
  expect(billNumbers(bills).agents[0]).toHaveProperty('from')
})

test('OpenCode answers with reasoning and no total still count', () => {
  const chat = session('o', [0], { agent: 'opencode' })
  const tokens = { input: 100, output: 20, reasoning: 9, cache: { read: 50, write: 0 } }

  recordTokens(chat, { created: T0, tokens: JSON.stringify(tokens) })

  expect(chat.usage).toMatchObject([{ input: 100, output: 20, read: 50 }])
})
