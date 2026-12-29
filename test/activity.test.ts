import { expect, test } from 'vitest'
import { readClaude } from '../src/logs/claude.ts'
import { activityOf } from '../src/metrics/activity.ts'
import { estimate } from '../src/metrics/pricing.ts'
import { reportOf } from '../src/reports/review.ts'
import { perAgent } from '../src/shared/agents.ts'
import type { Session } from '../src/shared/types.ts'
import { usageQuestions } from '../web/chat/answers/usage.tsx'
import { REVIEW } from '../web/demo/review.ts'
import { at, c, write } from './helpers.ts'

const noon = (day: number) => +new Date(2026, 2, day, 12)

function chat(id: string, days: number[]): Session {
  return {
    agent: 'claude',
    kind: 'main',
    surface: 'terminal',
    id,
    badLines: 0,
    project: '/private/app',
    events: days.map((d, line) => ({
      type: 'human',
      text: `private prompt ${line}`,
      queued: false,
      at: noon(d),
      ref: { file: id, line },
    })),
    calls: [{ id: '1', server: 'docs' }, { id: '2' }],
    skillsUsed: new Set(['review']),
    usage: [
      {
        id: 'a',
        at: noon(days[0]!),
        model: 'claude-opus-5-5',
        input: 100,
        output: 50,
        read: 1000,
        write5: 20,
        write60: 10,
      },
    ],
  }
}

test('the report combines calendar days and folder totals without counting copied chats or background work', async () => {
  const first = chat('a', [7, 8, 9])
  const second = chat('b', [11, 12])

  second.agent = 'codex'
  second.project = '/other/app'
  second.usage = [{ id: 'a', at: noon(12), input: 5000, output: 700, read: 200 }]

  const sessions: Session[] = [
    first,
    { ...first },
    second,
    { ...chat('c', [10]), kind: 'subagent' },
    { ...chat('d', [5]), kind: 'automatic' },
    { ...chat('e', [4]), unreadable: 'unknown' },
  ]

  const report = await reportOf(
    { sessions, failed: [] },
    perAgent(() => '/no-test-skills'),
    noon(13),
  )

  const all = report.activity!.all!

  expect(all.streak).toMatchObject({
    longest: 3,
    current: 2,
    active: 5,
    missed: 1,
    recent: [1, 1, 1, 0, 1, 1, 0],
  })

  expect(all).toMatchObject({
    chats: 2,
    count: 5,
    skills: [{ name: 'review', count: 2 }],
  })

  expect(all.projects).toEqual([
    { name: 'app', prompts: 3, sessions: 1 },
    { name: 'app (2)', prompts: 2, sessions: 1 },
  ])

  expect(JSON.stringify(report.activity)).not.toContain('private')
})

test('use iteration cache durations only when they reconcile with the response', async () => {
  const usage = {
    input_tokens: 100,
    output_tokens: 4,
    cache_creation_input_tokens: 30,
    cache_creation: { ephemeral_5m_input_tokens: 10 },
    iterations: [
      { cache_creation: { ephemeral_5m_input_tokens: 10 } },
      { cache_creation: { ephemeral_1h_input_tokens: 20 } },
    ],
  }

  const record = {
    type: 'assistant',
    timestamp: at(2),
    message: { id: 'a', content: [], usage, stop_reason: 'end_turn' },
  }

  const s = await readClaude(write('test.jsonl', [c.human(1, 'hello'), record]))

  expect(s.usage).toMatchObject([{ write5: 10, write60: 20, unpriced: 0 }])
})

test('a second model counts once whether the parent includes it or excludes it', async () => {
  const base = { input_tokens: 90, output_tokens: 10, cache_read_input_tokens: 800 }
  const extra = { model: 'claude-fable-5-2', input_tokens: 400, output_tokens: 2 }

  const response = (id: string, input: number, output: number) => ({
    type: 'assistant',
    timestamp: at(2),
    message: {
      id,
      content: [],
      model: 'claude-opus-5-5',
      stop_reason: 'end_turn',
      usage: { ...base, input_tokens: input, output_tokens: output, iterations: [base, extra] },
    },
  })

  const a = response('a', 90, 10)
  const b = response('b', 490, 12)
  const s = await readClaude(write('mixed.jsonl', [c.human(1, 'hello'), a, a, b, b]))

  expect(s.usage!.map((u) => [u.model, estimate(u).total])).toEqual([
    ['claude-opus-5-5', 900],
    ['claude-fable-5-2', 402],
    ['claude-opus-5-5', 900],
    ['claude-fable-5-2', 402],
  ])
})

test('standard prices include cached context at the long prompt threshold and never guess the billing model', () => {
  const usage = {
    id: 'x',
    at: noon(10),
    input: 72000,
    read: 200000,
    output: 10000,
    model: 'gpt-6-astra',
  }

  expect(estimate(usage).usd).toBeCloseTo(1.42)
  expect(estimate({ ...usage, input: 72001 }).usd).toBeCloseTo(2.59002, 6)

  expect(estimate({ ...usage, model: 'codex-auto-review' })).toEqual({
    total: 282000,
    usd: 0,
    priced: 0,
  })
})

test('prices follow the date and the length of the prompt', () => {
  const usage = {
    id: 'x',
    at: Date.UTC(2026, 11, 30),
    input: 100_000,
    read: 100_000,
    output: 10_000,
    model: 'gemini-3.8-flash',
  }

  expect(estimate(usage).usd).toBeCloseTo(0.12)
  expect(estimate({ ...usage, at: Date.UTC(2027, 0, 2) }).usd).toBeCloseTo(0.24)
  expect(estimate({ ...usage, model: 'gemini-3.1-pro-preview' }).usd).toBeCloseTo(0.34)

  expect(estimate({ ...usage, model: 'gemini-3.1-pro-preview', input: 100_001 }).usd).toBeCloseTo(
    0.620004,
    6,
  )
})

test('nobody can ask a question that has no data', () => {
  const talk: Session = { ...chat('a', [10]), calls: [], usage: [], skillsUsed: new Set() }
  const ids = (talks: Session[]) =>
    usageQuestions(activityOf(talks, noon(20)), [{ ...REVIEW, setup: undefined }]).map((q) => q.id)

  expect(ids([talk])).toEqual(['hours', 'streak', 'projects'])
  expect(ids([chat('a', [10])])).toEqual(['hours', 'skills', 'streak', 'projects'])
})

test('a stop that only follows a refusal is not counted again', () => {
  const ref = (line: number) => ({ file: 'a', line })

  const session: Session = {
    ...chat('a', [10]),
    events: [
      { type: 'human', text: 'hi', queued: false, at: noon(10), ref: ref(1) },
      { type: 'refused', tool: 'Bash', batch: 'b', at: noon(10) + 1000, ref: ref(2) },
      { type: 'turn_stop', byPerson: true, at: noon(10) + 1001, ref: ref(3) },
      { type: 'human', text: 'go on', queued: false, at: noon(10) + 5000, ref: ref(4) },
      { type: 'turn_stop', byPerson: true, at: noon(10) + 9000, ref: ref(5) },
    ],
  }

  expect(activityOf([session], noon(20)).agents[0]!.stops[12]).toBe(1)
})
