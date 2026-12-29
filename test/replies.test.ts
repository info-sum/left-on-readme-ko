import { expect, test } from 'vitest'
import { readClaude } from '../src/logs/claude.ts'
import { readCodex } from '../src/logs/codex.ts'
import { asksSomething, longest, measureReplies, medianMs } from '../src/metrics/replies.ts'
import { c, T0, write, x } from './helpers.ts'

const NOW = T0 + 10 * 86_400_000
const seconds = (spans: { ms: number }[]) => spans.map((s) => s.ms / 1000)

const claude = async (records: (object | string)[], now = NOW) =>
  measureReplies([await readClaude(write('a.jsonl', records))], now)

const codex = async (records: object[], name = 'rollout-a.jsonl') =>
  measureReplies([await readCodex(write(name, records))], NOW)

/** Older versions do not say who wrote a message. */
const withoutOrigin = (record: object) => ({ ...record, origin: undefined })

test('Claude: one normal exchange', async () => {
  const r = await claude([
    c.human(0, 'hi'),
    c.tool(5),
    c.result(6),
    c.end(20, 'Done.'),
    c.human(80, 'ok'),
    c.end(90, 'Bye.'),
  ])

  expect(seconds(r.yours)).toEqual([60])
  expect(seconds(r.agents)).toEqual([5, 10])
  expect(seconds(r.runs)).toEqual([20, 10])
  expect(r.leftOnRead).toHaveLength(0)
})

test('Claude: thinking and text records of one message use the last time', async () => {
  const thinking = {
    ...c.end(10, ''),
    message: {
      id: 'same',
      stop_reason: 'end_turn',
      content: [{ type: 'thinking', thinking: 'x' }],
    },
  }

  const text = {
    ...c.end(15, ''),
    message: { id: 'same', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] },
  }

  const r = await claude([c.human(0, 'hi'), thinking, text, c.human(25, 'ok')])

  expect(seconds(r.yours)).toEqual([10])
  expect(seconds(r.agents)).toEqual([15])
  expect(seconds(r.runs)).toEqual([15])
})

test('Claude: a message sent during a turn is not a reply and does not split the run', async () => {
  const r = await claude([
    c.human(0, 'hi'),
    c.tool(5),
    c.human(8, 'also this', { promptSource: 'queued' }),
    c.tool(10),
    c.end(30, 'Done.'),
  ])

  expect(r.yours).toHaveLength(0)
  expect(seconds(r.agents)).toEqual([5])
  expect(seconds(r.runs)).toEqual([30])
})

test('Claude: a stopped turn gives no reply time and no run', async () => {
  const r = await claude([
    c.human(0, 'hi'),
    c.tool(5),
    c.stop(9),
    c.human(50, 'no, do this'),
    c.end(60, 'Ok.'),
  ])

  expect(r.yours).toHaveLength(0)
  expect(seconds(r.runs)).toEqual([10])
})

test('Claude: an automatic wake-up restarts the silence but not the run', async () => {
  const r = await claude([
    c.human(0, 'hi'),
    c.end(10, 'Started.'),
    c.auto(100),
    c.end(110, 'Finished.'),
    c.human(130, 'ok'),
  ])

  expect(seconds(r.yours)).toEqual([20])
  expect(seconds(r.runs)).toEqual([10])
})

test('Claude: an API error is not a completed turn', async () => {
  const r = await claude([
    c.human(0, 'hi'),
    c.end(5, 'API Error', { isApiErrorMessage: true }),
    c.human(500, 'again'),
  ])

  expect(r.yours).toHaveLength(0)
})

test('a message sent less than one second after the turn was waiting in the app', async () => {
  const talk = (gap: number) => [c.human(0, 'hi'), c.end(10, 'ok'), c.human(10 + gap, 'next')]
  expect((await claude(talk(0.999))).yours).toHaveLength(0)
  expect((await claude(talk(1))).yours).toHaveLength(1)
})

test('a question counts with a sentence after it, but only if it asks the person', () => {
  for (const text of [
    'Merge it?',
    '**Should I?**',
    '継続しますか？',
    'Want me to push? The branch is ready.',
    'All done.\n\n1. Which one do you like?\n2. A or B',
    'Shall I run this?\n```sh\ngit push\n```',
    '**Shall I begin phase 6.5?** I will start with the tests.',
    'What is next? Should I wait for CI or start 6.12?\nBoth are small.',
    'Which issue would you like first?\nI recommend #97.',
    'Which contract?\n1. An enum\n2. A string\n\nMy recommendation: **1**.',
  ])
    expect(asksSomething(text), text).toBe(true)

  for (const text of [
    'Done.',
    'It matches `a?b` now.',
    'Should we merge? I think so.\n\nMerged.',
    'Why did it fail? The port was taken.',
    '```\nwant me to?\n```\nThat was the log.',
    'Why did it fail?\n- The port was taken.',
    'Should I stop. Is it ok?\n1. Yes\n2. No\n\nI chose 1 and it works.',
  ])
    expect(asksSomething(text), text).toBe(false)
})

test('left on read: needs a question, no answer, and 24 hours', async () => {
  const q = [c.human(0, 'hi'), c.end(10, 'Should I **merge it?**')]
  expect((await claude(q, T0 + 86_409_999)).leftOnRead).toHaveLength(0)
  expect((await claude(q, T0 + 86_410_000)).leftOnRead).toHaveLength(1)
  expect((await claude([c.human(0, 'hi'), c.end(10, 'Merged.')])).leftOnRead).toHaveLength(0)
  expect((await claude([...q, c.human(20, 'yes')])).leftOnRead).toHaveLength(0)
})

test('copied and continued sessions do not count twice', async () => {
  const start = [c.human(0, 'hi'), c.end(10, 'Merge?')]
  const a = await readClaude(write('a.jsonl', start))
  const b = await readClaude(write('b.jsonl', [...start, c.human(70, 'yes'), c.end(80, 'Ok.')]))

  for (const order of [
    [a, b],
    [b, a],
  ]) {
    const r = measureReplies(order, NOW)
    expect(seconds(r.yours)).toEqual([60])
    expect(seconds(r.runs).sort()).toEqual([10, 10])
    expect(r.leftOnRead).toHaveLength(0)
  }
})

test('subagent, automatic, and old logs are not measured', async () => {
  const talk = [c.human(0, 'hi'), c.end(10, 'ok'), c.human(20, 'x')]
  const sub = await readClaude(write('agent-1.jsonl', talk))

  const auto = await readClaude(
    write(
      'a.jsonl',
      talk.map((r) => ({ ...r, entrypoint: 'sdk-cli' })),
    ),
  )

  const old = await readClaude(write('b.jsonl', talk.map(withoutOrigin)))

  expect([sub.kind, auto.kind, old.kind]).toEqual(['subagent', 'automatic', 'main'])
  expect(old.unreadable).toBeTruthy()
  expect(measureReplies([sub, auto, old], NOW).yours).toHaveLength(0)
})

test('Claude: a log that marks only automatic messages is not measured', async () => {
  const unmarked = withoutOrigin(c.human(0, 'hi'))

  const s = await readClaude(
    write('a.jsonl', [unmarked, c.end(10, 'Merge?'), c.auto(20), c.end(30, 'Ok?')]),
  )

  expect(s.unreadable).toBeTruthy()
  expect(measureReplies([s], NOW).leftOnRead).toHaveLength(0)
})

test('Claude: no time is measured across a message from an unknown writer', async () => {
  const unmarked = withoutOrigin(c.human(50, 'who wrote this'))

  const r = await claude([
    c.human(0, 'hi'),
    c.end(10, 'ok'),
    unmarked,
    c.end(60, 'ok'),
    c.human(70, 'next'),
  ])

  expect(seconds(r.yours)).toEqual([10])
  expect(seconds(r.runs)).toEqual([10])
})

test('Claude: subagent records inside a main log are ignored', async () => {
  const r = await claude([
    c.human(0, 'hi'),
    c.end(10, 'Done.'),
    c.end(15, 'sub', { isSidechain: true }),
    c.human(30, 'ok'),
  ])

  expect(seconds(r.yours)).toEqual([20])
})

test('damaged lines are counted and skipped', async () => {
  const s = await readClaude(write('a.jsonl', [c.human(0, 'hi'), '{"broken', c.end(10, 'Ok.')]))
  expect(s.badLines).toBe(1)
  expect(measureReplies([s], NOW).runs).toHaveLength(1)
})

for (const name of ['rollout-a.jsonl', 'rollout-a.jsonl.zst']) {
  test(`Codex: normal exchange in ${name}`, async () => {
    const r = await codex(
      [
        x.meta(),
        x.human(1, 'hi'),
        x.call(4),
        x.agent(9, 'Done.'),
        x.end(10, 'Done.'),
        x.human(40, 'ok'),
        x.abort(45),
        x.human(90, 'go'),
        x.end(95, 'Ship it?'),
      ],
      name,
    )

    expect(seconds(r.yours)).toEqual([30])
    expect(seconds(r.agents)).toEqual([3])
    expect(seconds(r.runs)).toEqual([9, 5])
    expect(r.leftOnRead).toHaveLength(1)
  })
}

test('Codex: logs with both message formats count each message once', async () => {
  const s = await readCodex(
    write('rollout-a.jsonl', [x.meta(), x.human(1, 'hi'), x.oldHuman(1, 'hi'), x.end(5, 'ok')]),
  )

  expect(s.events.filter((e) => e.type === 'human')).toHaveLength(1)

  const old = await readCodex(
    write('rollout-b.jsonl', [x.meta(), x.oldHuman(1, 'hi'), x.end(5, 'ok')]),
  )

  expect(old.events.filter((e) => e.type === 'human')).toHaveLength(1)
})

test('Codex: a message added during a turn does not start a new one', async () => {
  const r = await codex([
    x.meta(),
    x.start(0),
    x.human(1, 'hi'),
    x.call(4),
    x.human(6, 'also this'),
    x.call(8),
    x.end(20, 'Done.'),
  ])

  expect(r.yours).toHaveLength(0)
  expect(seconds(r.agents)).toEqual([4])
  expect(seconds(r.runs)).toEqual([20])
})

test('Codex: a turn that never finished does not become a very long run', async () => {
  const r = await codex([
    x.meta(),
    x.start(0),
    x.human(1, 'hi'),
    x.call(4),
    x.start(90000),
    x.human(90001, 'still there?'),
    x.end(90010, 'Yes.'),
  ])

  expect(r.yours).toHaveLength(0)
  expect(seconds(r.runs)).toEqual([10])
})

test('Codex: a message added to an automatic turn is not a reply', async () => {
  const r = await codex([
    x.meta(),
    x.start(0),
    x.call(4),
    x.human(6, 'wait'),
    x.end(20, 'Done.'),
    x.start(29),
    x.human(30, 'ok'),
    x.end(35, 'Bye.'),
  ])

  expect(seconds(r.yours)).toEqual([9])
  expect(seconds(r.runs)).toEqual([6])
})

test('Claude: a turn that never finished does not become a very long run', async () => {
  const r = await claude([
    c.human(0, 'hi'),
    c.tool(5),
    c.human(90000, 'still there?'),
    c.end(90010, 'Yes.'),
  ])

  expect(r.yours).toHaveLength(0)
  expect(seconds(r.runs)).toEqual([10])
})

test('a finished turn still counts when the next turn is stopped', async () => {
  const cx = await codex([
    x.meta(),
    x.start(0),
    x.human(1, 'hi'),
    x.end(20, 'Done.'),
    x.start(9000),
    x.abort(9001),
  ])

  expect(seconds(cx.runs)).toEqual([20])

  const cl = await claude([c.human(0, 'hi'), c.end(20, 'Done.'), c.stop(9000)])
  expect(seconds(cl.runs)).toEqual([20])
})

test('Codex: a message written late to the log uses the start of its turn', async () => {
  const r = await codex([
    x.meta(),
    x.start(0),
    x.human(1, 'hi'),
    x.end(10, 'Done.'),
    x.start(40),
    x.human(140, 'ok'),
    x.call(145),
    x.end(150, 'Bye.'),
  ])

  expect(seconds(r.yours)).toEqual([30])
  expect(seconds(r.agents)).toEqual([105])
  expect(seconds(r.runs)).toEqual([10, 110])
})

test('Codex: session kinds and apps', async () => {
  const read = async (source: unknown, originator?: string) => {
    const s = await readCodex(write('rollout-a.jsonl', [x.meta(source, originator)]))
    return [s.kind, s.surface]
  }

  expect(await read('cli')).toEqual(['main', 'terminal'])
  expect(await read('vscode', 'codex-tui')).toEqual(['main', 'terminal'])
  expect(await read('vscode', 'Codex Desktop')).toEqual(['main', 'desktop'])
  expect(await read({ subagent: {} }, 'Codex Desktop')).toEqual(['subagent', 'desktop'])
  expect((await read('exec'))[0]).toBe('automatic')
})

test('Codex: CLI logs can describe an automated run even when they include user messages', async () => {
  const run = (thread_source: string) =>
    codex([
      { type: 'session_meta', payload: { source: 'cli', thread_source } },
      x.start(0),
      x.oldHuman(0, 'Check the build'),
      x.end(10, 'Retry?'),
    ])

  for (const nobody of ['codex_exec', 'guardian_review', 'memory_consolidation', 'automation'])
    expect((await run(nobody)).leftOnRead).toHaveLength(0)
  for (const person of ['user', 'tui_side_chat'])
    expect((await run(person)).leftOnRead).toHaveLength(1)
})

test('median and longest', () => {
  const span = (ms: number) => ({
    ms,
    at: 0,
    ref: { file: 'f', line: ms },
    agent: 'claude' as const,
  })

  expect(medianMs([])).toBeUndefined()
  expect(medianMs([span(3), span(1), span(2)])).toBe(2)
  expect(medianMs([span(4), span(1), span(2), span(3)])).toBe(2.5)
  expect(longest([])).toBeUndefined()
  expect(longest([span(1), span(9), span(3)])).toEqual(span(9))
})
