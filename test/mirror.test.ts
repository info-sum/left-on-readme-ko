import { expect, test } from 'vitest'
import { mirrorOf } from '../src/reports/mirror.ts'
import type { Event, Session } from '../src/shared/types.ts'

const ref = { file: 'private.jsonl', line: 10 }
const now = +new Date(2026, 11, 23, 23, 59)

const human = (at: number, text: string, queued = false): Event => ({
  at,
  ref,
  type: 'human',
  text,
  queued,
})

const end = (at: number): Event => ({ at, ref, type: 'turn_end', lastText: 'Tests passed.' })

const session = (id: string, ...events: Event[]): Session => ({
  id,
  events,
  kind: 'main',
  agent: 'codex',
  surface: 'terminal',
  badLines: 0,
  skillsUsed: new Set(),
})

const exchange = (t: number, text = 'Run the tests.') =>
  session(
    String(t),
    human(t, 'Fix checkout'),
    end(t + 1),
    { type: 'turn_start', at: t + 2, ref },
    human(t + 2, text),
  )

test('local boundaries, even medians, Unicode and missing data', () => {
  const at = (hour: number) => +new Date(2026, 11, 23, hour)

  const m = mirrorOf(
    [
      session(
        'one',
        human(at(0), 'café'),
        human(at(5), 'outside'),
        human(at(9), 'it’s fine'),
        human(at(17), 'one two three'),
        human(at(18), 'outside'),
        human(now + 1, 'future'),
      ),
    ],
    now,
  )

  expect(m.night).toEqual({ count: 1, median: 1 })
  expect(m.day).toEqual({ count: 2, median: 2.5 })
  expect(m.weeks[0]?.count).toBe(5)
  expect(m.weeks[1]?.count).toBe(0)
  expect(mirrorOf([], now)).toMatchObject({ count: 0, habits: [], replay: { total: 0 } })
})

test('copies, forks, automation, commands and unmarked sessions do not inflate the portrait', () => {
  const s = exchange(100)

  const m = mirrorOf(
    [
      s,
      structuredClone(s),
      { ...exchange(120), forkedFrom: '100' },
      { ...exchange(130), kind: 'automatic' },
      { ...exchange(140), kind: 'subagent' },
      { ...exchange(150), unreadable: 'unmarked' },
      session(
        'empty',
        ...[
          '',
          '/plan',
          '<command>',
          '[Request interrupted by user]',
          '```run the tests```',
          'a'.repeat(2001),
        ].map((x, i) => human(200 + i, x)),
      ),
    ],
    now,
  )

  expect(m).toMatchObject({ count: 2, chats: 1, habits: [], replay: { eligible: 1 } })
  expect(JSON.stringify(m)).not.toContain(ref.file)
})

test('coach counts distinct chats, keeps verbatim evidence and treats generated rules separately', () => {
  const last = exchange(now - 5, 'Please run the tests. Keep the API stable.')
  last.events.push(human(now - 1, 'Keep the API stable.'))

  const older = {
    ...exchange(+new Date(2026, 11, 16), 'Run pytest. Keep the API stable.'),
    agent: 'claude' as const,
  }

  const m = mirrorOf([last, older], now)

  expect(m.habits).toHaveLength(2)

  expect(m.habits[0]).toMatchObject({
    suggested: true,
    count: 2,
    after: 2,
    today: 1,
    recent: 1,
    prior: 1,
  })

  expect(m.habits[0]?.examples.map((x) => x.text)).toEqual(['Please run the tests.', 'Run pytest.'])

  expect(m.habits[1]).toMatchObject({
    rule: 'Keep the API stable.',
    suggested: false,
    count: 2,
    after: 1,
  })

  expect(m.followups[0]?.task).toBe('Fix checkout')
})

test('queued prompts, blank replies and intervening automatic turns never count as pairs', () => {
  const m = mirrorOf(
    [
      session(
        'a',
        human(1, 'Earlier task'),
        end(2),
        human(3, 'Queued', true),
        end(4),
        { ref, at: 5, type: 'auto' },
        human(6, 'Run tests please'),
        { ref, at: 7, type: 'turn_end', lastText: ' ' },
        human(8, 'One more thing'),
      ),
    ],
    now,
  )

  expect(m.replay.eligible).toBe(0)
  expect(m.followups).toEqual([])
})

test('replay uses only strictly earlier closed chats and counts unknown replies as misses', () => {
  const a = exchange(10)
  const b = exchange(20)
  const overlaps = exchange(15)
  const c = exchange(30, 'Something else entirely')

  overlaps.events.push(end(30))

  const first = mirrorOf([c, b, overlaps, a], now).replay

  expect(first).toMatchObject({
    total: 1,
    hits: 0,
    eligible: 4,
    rounds: [{ support: 2, correct: false }],
  })

  const later = mirrorOf([exchange(100), b, c, a, overlaps], now).replay
  expect(later.rounds[1]).toEqual(first.rounds[0])
  expect(later.hits).toBe(1)
})

test('one long chat cannot teach a pattern and the display cap does not change the score', () => {
  const s = exchange(1)
  s.events.push(end(4), human(5, 'Run the tests.'))

  expect(mirrorOf([s, exchange(10)], now).replay.total).toBe(0)

  const replay = mirrorOf(
    Array.from({ length: 32 }, (_, i) => exchange(10 * i + 1)),
    now,
  ).replay

  expect(replay.rounds).toHaveLength(24)
  expect(replay.hits).toBe(30)
  expect(replay.total).toBe(30)
})

test('the memory game uses two distinct real replies, without inventing a prediction', () => {
  const a = exchange(10, 'First reply')
  const b = exchange(20, 'Second reply')
  const c = exchange(30, 'Second reply')
  const { total, memories } = mirrorOf([c, b, a], now).replay

  expect(total).toBe(0)

  expect(memories.map((x) => [x.at, x.reply, x.alternative])).toEqual([
    [32, 'Second reply', 'First reply'],
    [22, 'Second reply', 'First reply'],
  ])

  a.events.push(end(31))

  expect(mirrorOf([a, b, c], now).replay.memories).toEqual([])
})
