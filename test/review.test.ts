import { expect, test } from 'vitest'
import { readClaude } from '../src/logs/claude.ts'
import { readCodex } from '../src/logs/codex.ts'
import { defaultRoots } from '../src/logs/folders.ts'
import { reportOf } from '../src/reports/review.ts'
import type { Session } from '../src/shared/types.ts'
import { at, c, T0, write, x } from './helpers.ts'

test('a plan sent back is not a fight in the worst chat', async () => {
  const plan = (s: number, id: string) => [
    c.use(s, id, 'ExitPlanMode', id),
    c.refuse(s + 1, id),
    c.human(s + 2, 'no'),
  ]

  const stop = (s: number) => [c.tool(s), c.stop(s + 1), c.human(s + 2, 'no')]

  const of = async (...records: object[]) => {
    const session = await readClaude(write('s.jsonl', [c.human(0, 'go'), ...records]))

    return (
      await reportOf(
        { sessions: [session], failed: [] },
        defaultRoots({ CLAUDE_CONFIG_DIR: '/none', CODEX_HOME: '/none' }),
        T0 + 1e9,
      )
    ).reviews[0]!.fights
  }

  expect(await of(...plan(1, 'a'), ...plan(5, 'b'), ...stop(9))).toMatchObject({
    stopped: 1,
    plans: 2,
    worst: undefined,
  })

  expect(await of(...plan(1, 'a'), ...stop(5), ...stop(9))).toMatchObject({
    stopped: 2,
    plans: 1,
    worst: { count: 2 },
  })
})

test('a copy of a chat is not a second conversation', async () => {
  const records = [c.human(0, 'go'), c.end(5, 'Done.')]

  const [first, copy, other] = await Promise.all(
    [records, [...records, c.human(9, 'more')], [c.human(50, 'go')]].map((r, i) =>
      readClaude(write(`s${i}.jsonl`, r)),
    ),
  )

  const { reviews } = await reportOf(
    { sessions: [first!, copy!, other!], failed: [] },
    defaultRoots({ CLAUDE_CONFIG_DIR: '/none', CODEX_HOME: '/none' }),
    T0,
  )

  expect(reviews[0]).toMatchObject({ conversations: 2, style: { messages: 3 } })
})

const codex = async (id: string, records: object[], from?: string) =>
  readCodex(
    write(`rollout-${id}.jsonl`, [
      {
        timestamp: at(0),
        type: 'session_meta',
        payload: { id, source: 'cli', forked_from_id: from },
      },
      ...records,
    ]),
  )

const start = (s: number, began = s) => ({
  timestamp: at(s),
  type: 'event_msg',
  payload: { type: 'task_started', started_at: Math.floor(T0 / 1000) + began },
})

const both = async (...sessions: Session[]) =>
  (
    await reportOf(
      { sessions, failed: [] },
      defaultRoots({ CLAUDE_CONFIG_DIR: '/none', CODEX_HOME: '/none' }),
      T0 + 1e9,
    )
  ).reviews[0]!

test('damaged project metadata and unsafe IDs never become resume instructions', async () => {
  const chat = async (sessionId: string) =>
    both(
      await readClaude(
        write('q.jsonl', [
          c.human(0, 'Check invoices', { cwd: {} }),
          c.end(8, 'Any more?', { sessionId }),
        ]),
      ),
    )

  for (const id of ['oops; invalid argument', '--help', '$(date)']) {
    expect((await chat(id)).unanswered).toMatchObject([
      { project: '', open: '', said: 'Any more?' },
    ])
  }

  expect((await chat('a-b_2')).unanswered[0]?.open).toBe('claude --resume a-b_2')
})

test('the rules suggestion needs enough eligible prompts', async () => {
  const prompts = Array.from({ length: 19 }, (_, i) => c.human(i, 'Use simple functions'))
  const chat = async (last: string) =>
    both(await readClaude(write('q.jsonl', [...prompts, c.human(20, last)])))

  expect((await chat('yes')).canSuggestRules).toBe(false)
  expect((await chat('Use simple functions')).canSuggestRules).toBe(true)
})

test('a Codex fork does not count the copied messages again', async () => {
  const first = await codex('a', [
    start(0),
    x.human(0, 'one'),
    x.end(4, 'Done.'),
    start(60),
    x.human(60, 'two'),
    x.end(64, 'Done.'),
  ])

  const fork = await codex(
    'b',
    [
      start(900, 0),
      x.human(900, 'one'),
      x.end(900, 'Done.'),
      start(900, 60),
      x.human(900, 'two'),
      x.end(900, 'Done.'),
      start(950),
      x.human(950, 'three'),
      x.end(955, 'Done.'),
    ],
    'a',
  )

  expect(await both(first, fork)).toMatchObject({ conversations: 1, style: { messages: 3 } })
})

test('a question that a Codex fork goes on from is not left on read', async () => {
  const first = await codex('a', [start(0), x.human(0, 'one'), x.end(4, 'Should I?')])
  expect((await both(first)).unanswered).toHaveLength(1)

  expect(
    (await both(first, await codex('b', [start(9), x.human(9, 'yes'), x.end(12, 'Done.')], 'a')))
      .unanswered,
  ).toHaveLength(0)
})

test('a refusal in a copy with new ids counts once', async () => {
  const of = (id: string) =>
    readClaude(
      write(`${id}.jsonl`, [c.human(0, 'go'), c.use(1, 't', 'Bash', id), c.refuse(2, 't')]),
    )

  expect((await both(await of('m1'), await of('m2'))).fights.refused).toBe(1)
})
