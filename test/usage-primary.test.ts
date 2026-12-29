import { expect, test } from 'vitest'
import { readClaude } from '../src/logs/claude.ts'
import { readCodex } from '../src/logs/codex.ts'
import { estimate } from '../src/metrics/pricing.ts'
import { at, c, T0, write, x } from './helpers.ts'

const response = (s: number, id: string, usage: object, content: object[] = []) => ({
  type: 'assistant',
  timestamp: at(s),
  message: { id, model: 'claude-opus-4-7', usage, content, stop_reason: 'tool_use' },
})

test('Claude keeps the last complete usage per response and leaves unclassified cache writes unpriced', async () => {
  const counts = {
    input_tokens: 3,
    output_tokens: 9,
    cache_read_input_tokens: 41,
    cache_creation_input_tokens: 17,
  }

  const streamed = response(4, 'a', { ...counts, output_tokens: 1 })

  const session = await readClaude(
    write('chat.jsonl', [
      response(1, 'a', { ...counts, output_tokens: 2 }),
      response(2, 'b', counts),
      response(3, 'a', {
        ...counts,
        cache_creation: { ephemeral_5m_input_tokens: 7, ephemeral_1h_input_tokens: 6 },
      }),
      { ...streamed, message: { ...streamed.message, stop_reason: null } },
      response(5, 'a', { input_tokens: 4 }),
      response(6, 'bad', { ...counts, cache_read_input_tokens: -1 }),
      response(7, 'bad', { ...counts, input_tokens: '3' }),
      response(8, 'c', { ...counts, cache_creation: { ephemeral_5m_input_tokens: 18 } }),
    ]),
  )

  expect(session.usage).toEqual([
    {
      id: 'a',
      model: 'claude-opus-4-7',
      at: T0 + 3000,
      input: 3,
      output: 9,
      read: 41,
      write5: 7,
      write60: 6,
      unpriced: 4,
    },
    {
      id: 'b',
      model: 'claude-opus-4-7',
      at: T0 + 2000,
      input: 3,
      output: 9,
      read: 41,
      write5: 0,
      write60: 0,
      unpriced: 17,
    },
    {
      id: 'c',
      model: 'claude-opus-4-7',
      at: T0 + 8000,
      input: 3,
      output: 9,
      read: 41,
      unpriced: 17,
    },
  ])
})

test('Claude counts requested tools, even when refused, and accounts for a sidechain only in its own file', async () => {
  const tool = { type: 'tool_use', name: 'mcp__docs__open', id: 'open' }

  const side = {
    ...response(4, 'child', { input_tokens: 2, output_tokens: 4 }, [{ ...tool, id: 'child-call' }]),
    isSidechain: true,
  }

  const main = await readClaude(
    write('chat.jsonl', [
      c.human(0, 'Base directory for this skill: ~/.claude/skills/example'),
      c.human(1, 'Base directory for this skill: ~/.claude/skills/review\nInstructions', {
        isMeta: true,
      }),
      response(2, 'a', {}, [tool, { type: 'server_tool_use', id: 'ask', name: 'advisor' }]),
      response(3, 'a', {}, [
        tool,
        { type: 'mcp_tool_use', id: 'get', server_name: 'db', name: 'query' },
      ]),
      side,
      c.refuse(5, 'open'),
      c.result(6),
    ]),
  )

  expect(main.calls).toEqual([
    { id: 'open', server: 'docs' },
    { id: 'ask' },
    { id: 'get', server: 'db' },
  ])

  expect(main.usage ?? []).toEqual([])
  expect(main.skillsUsed).toEqual(new Set(['review']))

  const sub = await readClaude(write('agent-child.jsonl', [side]))
  expect(sub.calls).toEqual([{ id: 'child-call', server: 'docs' }])
  expect(sub.usage).toMatchObject([{ id: 'child', input: 2, output: 4 }])
})

const item = (payload: object) => ({ type: 'response_item', timestamp: at(1), payload })
const event = (s: number, payload: object) => ({ type: 'event_msg', timestamp: at(s), payload })
const context = (model: string) => ({ type: 'turn_context', timestamp: at(1), payload: { model } })

const counts = (input_tokens: number, cached_input_tokens: number, output_tokens: number) => ({
  input_tokens,
  cached_input_tokens,
  output_tokens,
})

const snapshot = (s: number, total_token_usage: object) =>
  event(s, {
    type: 'token_count',
    info: { total_token_usage, last_token_usage: counts(99, 0, 9) },
  })

test('Codex attributes cumulative deltas to the active model, ignoring stale, repeated and malformed snapshots', async () => {
  const records = [
    x.meta(),
    x.start(0),
    context('gpt-5.4'),
    event(1, { type: 'token_count', info: null }),
    snapshot(2, { ...counts(50, 40, 7), reasoning_output_tokens: 3 }),
    context('gpt-5.4-mini'),
    snapshot(3, counts(50, 40, 7)),
    snapshot(4, counts(40, 20, 5)),
    snapshot(5, counts(61, 70, 9)),
    snapshot(6, counts(55, 42, 8.5)),
    snapshot(7, counts(80, 55, 11)),
  ]

  const session = await readCodex(write('rollout-a.jsonl', records))

  expect(session.usage).toMatchObject([
    { model: 'gpt-5.4', at: T0 + 2000, input: 10, read: 40, output: 7 },
    { model: 'gpt-5.4-mini', at: T0 + 7000, input: 15, read: 15, output: 4 },
  ])

  const ids = session.usage!.map((u) => u.id)
  expect(new Set(ids).size).toBe(2)

  const copy = await readCodex(write('rollout-b.jsonl.zst', [x.meta(), ...records]))
  expect(copy.usage!.map((u) => u.id)).toEqual(ids)
})

test('Codex reserves cache writes without charging them twice against the reported total', async () => {
  const session = await readCodex(
    write('rollout-a.jsonl', [
      x.meta(),
      x.start(0),
      snapshot(1, { ...counts(50, 30, 7), cache_write_input_tokens: 4, total_tokens: 57 }),
      snapshot(2, { ...counts(80, 40, 10), cache_write_input_tokens: 6, total_tokens: 90 }),
      { ...x.meta(), payload: { id: 'other' } },
      x.start(3),
      snapshot(3, { ...counts(20, 10, 5), cache_write_input_tokens: 6, total_tokens: 31 }),
    ]),
  )

  expect(session.usage).toMatchObject([
    { input: 16, read: 30, output: 7, unpriced: 4 },
    { input: 18, read: 10, output: 3, unpriced: 2 },
    { input: 10, read: 10, output: 5, unpriced: 6 },
  ])
})

test('flat Codex exports resume counts by thread and report the model from session metadata', async () => {
  const meta = (id: string) => ({ ...x.meta(), payload: { id, model: 'gpt-5.5' } })
  const total = event(1, { type: 'token_count', ...counts(100, 75, 15) })

  const session = await readCodex(
    write('rollout-a.jsonl', [
      meta('a'),
      x.start(0),
      total,
      meta('a'),
      total,
      meta('b'),
      x.start(1),
      total,
    ]),
  )

  expect(session.usage).toMatchObject(
    Array(2).fill({ model: 'gpt-5.5', input: 25, read: 75, output: 15 }),
  )

  expect(session.usage![0]!.id).not.toBe(session.usage![1]!.id)
})

test('Codex: a total from before the first turn belongs to another thread', async () => {
  const repeated = snapshot(1, counts(500, 400, 20))

  const session = await readCodex(
    write('rollout-a.jsonl', [
      x.meta({ subagent: { other: 'guardian' } }),
      repeated,
      x.start(2),
      repeated,
      snapshot(3, counts(560, 430, 25)),
    ]),
  )

  expect(session.usage).toMatchObject([{ at: T0 + 3000, input: 30, read: 30, output: 5 }])
})

test('Codex: a record of an answer counts once, and also when the totals leave it out', async () => {
  const answer = (s: number, response_id: string, usage: object, model?: string) => ({
    type: 'token_usage_record',
    timestamp: at(s),
    payload: { response_id, model, usage },
  })

  const session = await readCodex(
    write('rollout-a.jsonl', [
      x.meta(),
      x.start(0),
      context('gpt-6.1-sol'),
      // From before an update of Codex, so there is no record.
      snapshot(1, counts(100, 60, 10)),
      answer(2, 'resp_1', counts(50, 20, 5)),
      snapshot(2, counts(150, 80, 15)),
      // The summary has a record, and the total stays the same.
      answer(3, 'resp_summary', counts(150, 140, 30), 'gpt-6-luna'),
      snapshot(3, counts(150, 80, 15)),
      answer(4, 'resp_2', counts(40, 0, 4)),
      snapshot(4, counts(190, 80, 19)),
      answer(5, '', counts(1, 0, 1)),
      answer(5, 'resp_bad', counts(1, 2, 1)),
    ]),
  )

  expect(session.usage).toMatchObject([
    { model: 'gpt-6.1-sol', input: 40, read: 60, output: 10 },
    { id: 'resp_1', model: 'gpt-6.1-sol', input: 30, read: 20, output: 5 },
    { id: 'resp_summary', model: 'gpt-6-luna', input: 10, read: 140, output: 30 },
    { id: 'resp_2', model: 'gpt-6.1-sol', input: 40, read: 0, output: 4 },
  ])
})

test('Codex: a header that repeats does not hide the model', async () => {
  const session = await readCodex(
    write('rollout-a.jsonl', [
      x.meta(),
      x.start(0),
      context('gpt-6.1-sol'),
      x.meta(),
      snapshot(1, counts(100, 60, 10)),
    ]),
  )

  expect(session.usage).toMatchObject([{ model: 'gpt-6.1-sol', input: 40 }])
})

test('the speed and the place of an answer change its price', async () => {
  const settings = (service_tier: string) =>
    event(1, { type: 'thread_settings_applied', thread_settings: { service_tier } })

  const codex = await readCodex(
    write('rollout-a.jsonl', [
      { ...x.meta(), payload: { ...x.meta().payload, model: 'gpt-6.1-sol' } },
      x.start(0),
      ...['default', 'priority', 'flex', 'ultrafast'].flatMap((tier, i) => [
        settings(tier),
        snapshot(2 + i, counts(1e5 * (i + 1), 0, 0)),
      ]),
    ]),
  )

  expect(codex.usage!.map((usage) => estimate(usage).usd)).toEqual([0.2, 0.4, 0.1, 0])
  expect(estimate(codex.usage![3]!)).toMatchObject({ total: 1e5, priced: 0 })

  const fast = { ...codex.usage![1]!, speed: 'priority' }

  expect(estimate({ ...fast, model: 'gpt-5.5' }).usd).toBeCloseTo(1.25)
  expect(estimate({ ...fast, model: 'gpt-5.5', input: 3e5 }).priced).toBe(0)
  expect(estimate({ ...fast, model: 'gpt-5.2' }).usd).toBeCloseTo(0.35)
  expect(estimate({ ...fast, model: 'gpt-5.3-codex' }).priced).toBe(0)

  const tokens = { input_tokens: 1e5, output_tokens: 0 }

  const priceOf = async (model: string, more: object) => {
    const record = response(1, 'a', { ...tokens, ...more })
    const file = write('chat.jsonl', [{ ...record, message: { ...record.message, model } }])
    const { usage } = await readClaude(file)

    return estimate(usage![0]!)
  }

  const slow = { speed: 'standard', inference_geo: 'global' }

  expect((await priceOf('claude-opus-5-6', slow)).usd).toBeCloseTo(0.4)
  expect((await priceOf('claude-opus-5-6', { speed: 'fast' })).usd).toBeCloseTo(0.8)
  expect((await priceOf('claude-opus-5-6', { inference_geo: 'us' })).usd).toBeCloseTo(0.44)
  expect(await priceOf('claude-opus-4-7', { speed: 'fast' })).toMatchObject({ priced: 0, usd: 0 })
})

test('Codex uses MCP item metadata and counts a request once in either representation', async () => {
  const complete = (id: string, server: string) =>
    event(2, { type: 'item_completed', item: { type: 'McpToolCall', id, server, tool: 'query' } })

  const session = await readCodex(
    write('rollout-a.jsonl', [
      x.meta(),
      item({ type: 'function_call', call_id: 'a', namespace: 'mcp__editor', name: 'query' }),
      item({ type: 'function_call', call_id: 'b', namespace: 'mcp__alias', name: 'query' }),
      complete('b', 'docs'),
      complete('c', 'db'),
    ]),
  )

  expect(session.calls).toEqual([
    { id: 'a', server: 'editor' },
    { id: 'b', server: 'docs' },
    { id: 'c', server: 'db' },
  ])
})

test('Codex excludes duplicate requests, outputs, copied history and skill listings', async () => {
  const call = item({
    type: 'function_call',
    call_id: 'a',
    namespace: 'mcp__editor__',
    name: 'inspect',
  })

  const session = await readCodex(
    write('rollout-a.jsonl', [
      { ...x.meta(), payload: { ...x.meta().payload, forked_from_id: 'parent' } },
      x.call(0),
      snapshot(0, counts(20, 8, 4)),
      x.start(3),
      snapshot(4, counts(24, 10, 5)),
      call,
      call,
      item({ type: 'function_call_output', call_id: 'a' }),
      event(5, { type: 'mcp_tool_call_end', call_id: 'a', invocation: { server: 'editor' } }),
      item({ type: 'custom_tool_call', call_id: 'b', name: 'apply_patch' }),
      item({ type: 'function_call', call_id: 'c', name: 'mcp__alias__fetch', server: 'docs' }),
      item({ type: 'web_search_call' }),
      item({ type: 'web_search_call' }),
      item({
        type: 'message',
        role: 'user',
        content: [{ text: '<skills>~/.codex/skills/idle/SKILL.md</skills>' }],
      }),
      item({
        type: 'message',
        role: 'user',
        content: [
          {
            text: '<skill>\n<name>active</name>\n<path>~/.codex/skills/active/SKILL.md</path>\n</skill>',
          },
        ],
      }),
    ]),
  )

  expect(session.usage).toMatchObject([{ input: 2, read: 2, output: 1 }])

  expect(session.calls?.slice(0, 3)).toEqual([
    { id: 'a', server: 'editor' },
    { id: 'b' },
    { id: 'c', server: 'docs' },
  ])

  expect(new Set(session.calls?.map((call) => call.id)).size).toBe(5)
  expect(session.calls).toHaveLength(5)
  expect(session.skillsUsed).toEqual(new Set(['active']))
})
