import { expect, test } from 'vitest'
import { readClaude } from '../src/logs/claude.ts'
import { readCodex } from '../src/logs/codex.ts'
import { measureFights } from '../src/metrics/fights.ts'
import { measureReplies } from '../src/metrics/replies.ts'
import { at, c, T0, write, x } from './helpers.ts'

const LATER = T0 + 10 * 86_400_000

const claude = async (...records: object[]) =>
  measureFights([await readClaude(write('s.jsonl', records))], LATER)

const kinds = (f: Awaited<ReturnType<typeof claude>>) => f.fights.map((v) => v.kind)

test('one refusal that also writes a stop is one fight', async () => {
  const f = await claude(
    c.human(0, 'go'),
    c.use(1, 't1', 'Bash'),
    c.refuse(2, 't1'),
    c.stop(2),
    c.human(9, 'no'),
  )

  expect(f.fights).toMatchObject([{ kind: 'refused', tool: 'Bash' }])
})

test('Esc while a command runs is a stop, although the log has the text of a refusal', async () => {
  const running =
    "The user doesn't want to proceed with this tool use. Correction to the text above: this call was stopped while running, not refused before it ran."

  const f = await claude(
    c.human(0, 'go'),
    c.use(1, 't1', 'Bash'),
    c.refuse(9, 't1', running),
    c.stop(9.001),
    c.human(20, 'no'),
  )

  expect(f.fights).toMatchObject([{ kind: 'stopped', tool: '' }])
})

test('without permission questions there is nothing to refuse, except a plan', async () => {
  const free = { permissionMode: 'bypassPermissions' }

  const f = await claude(
    c.human(0, 'go', free),
    c.use(1, 'a', 'Bash', 'm1'),
    c.refuse(2, 'a'),
    c.stop(2),
    c.human(10, 'plan it', free),
    c.use(11, 'b', 'ExitPlanMode', 'm2'),
    c.refuse(12, 'b'),
    c.human(20, 'go', { permissionMode: 'default' }),
    c.use(21, 'c', 'Bash', 'm3'),
    c.refuse(22, 'c'),
  )

  expect(kinds(f)).toEqual(['stopped', 'plan', 'refused'])
})

test('refusals inside one agent message are one fight', async () => {
  expect(
    kinds(
      await claude(
        c.human(0, 'go'),
        c.use(1, 'a', 'Bash'),
        c.use(1, 'b', 'Edit'),
        c.refuse(2, 'a'),
        c.refuse(2, 'b'),
      ),
    ),
  ).toEqual(['refused'])
})

test('plans are separate, and a closed question is not a fight', async () => {
  expect(
    kinds(
      await claude(
        c.human(0, 'go'),
        c.use(1, 'a', 'ExitPlanMode', 'm1'),
        c.refuse(2, 'a'),
        c.human(3, 'x'),
        c.use(4, 'b', 'AskUserQuestion', 'm2'),
        c.refuse(5, 'b'),
        c.stop(5),
      ),
    ),
  ).toEqual(['plan'])
})

test('a rule that blocks an action is not the person', async () => {
  expect(
    kinds(
      await claude(
        c.human(0, 'go'),
        c.use(1, 'a', 'Bash'),
        c.refuse(2, 'a', 'This command requires approval'),
      ),
    ),
  ).toEqual([])
})

test('a stop after new work is a new fight', async () => {
  expect(
    kinds(
      await claude(
        c.human(0, 'go'),
        c.use(1, 'a', 'Bash', 'm1'),
        c.refuse(2, 'a'),
        c.tool(3),
        c.stop(4),
      ),
    ),
  ).toEqual(['refused', 'stopped'])
})

test('an app error and a closed app are not fights', async () => {
  expect(kinds(await claude(c.human(0, 'go'), c.end(1, 'x', { isApiErrorMessage: true })))).toEqual(
    [],
  )

  const codex = await readCodex(
    write('rollout-a.jsonl', [
      x.meta(),
      x.start(0),
      x.human(1, 'a'),
      x.start(2),
      x.human(3, 'b'),
      x.abort(4, 'replaced'),
      x.start(5),
      x.human(6, 'c'),
      x.abort(7),
    ]),
  )

  expect(measureFights([codex], LATER).fights).toHaveLength(1)
})

test('compressed chats count once, and Codex writes two records for one', async () => {
  const f = await claude(c.human(0, 'go'), c.compact(1), c.compact(2, 'manual'))
  expect(f.forgot.map((v) => v.manual)).toEqual([false, true])

  const codex = await readCodex(
    write('rollout-b.jsonl', [
      x.meta(),
      x.human(1, 'a'),
      { timestamp: at(2), type: 'compacted', payload: {} },
      { timestamp: at(2), type: 'event_msg', payload: { type: 'context_compacted' } },
    ]),
  )

  expect(measureFights([codex], LATER).forgot).toHaveLength(1)
})

test('a compressed chat does not change a reply time', async () => {
  const s = await readClaude(
    write('s.jsonl', [c.human(0, 'go'), c.end(5, 'ok'), c.compact(6), c.human(65, 'next')]),
  )

  expect(measureReplies([s], LATER).yours.map((v) => v.ms)).toEqual([60_000])
})

test('walked out needs 24 hours and no return', async () => {
  const records = [c.human(0, 'go'), c.tool(1), c.stop(2)]

  expect((await claude(...records)).walkedOut).toHaveLength(1)
  expect((await claude(...records, c.human(3, 'sorry'))).walkedOut).toHaveLength(0)

  expect(
    measureFights([await readClaude(write('s.jsonl', records))], T0 + 1000).walkedOut,
  ).toHaveLength(0)
})
