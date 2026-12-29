import { randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { readClaude } from '../src/logs/claude.ts'
import { readCodex } from '../src/logs/codex.ts'
import { readCopilot } from '../src/logs/copilot.ts'
import { NOTHING, readRecords, type Skim } from '../src/logs/records.ts'
import type { Session } from '../src/shared/types.ts'
import { at, write, x } from './helpers.ts'

const CHUNK = 1 << 18
const PAD = 'x'.repeat(1500)

/** Writes the text as it is, without a newline at the end. */
function raw(text: string, name = 'a.jsonl') {
  const file = write(name, [])
  writeFileSync(file, text)
  return file
}

async function all(file: string, skim?: Skim) {
  const found = []
  for await (const { line, record } of readRecords(file, skim)) found.push([line, record])
  return found
}

/**
 * A space at the start of each line hides it from every skim, so all of it
 * is parsed. Both ways must agree.
 */
async function sameAsParsed(
  read: (file: string) => Promise<Session>,
  name: string,
  records: (object | string)[],
) {
  const file = write(name, records)
  const fast = await read(file)

  writeFileSync(file, readFileSync(file, 'utf8').replace(/^/gm, ' '))

  expect(fast).toEqual(await read(file))

  return fast
}

test('lines have the right numbers with any line end, and damaged lines are reported', async () => {
  expect(await all(raw(''))).toEqual([])
  expect(await all(raw('\n\n'))).toEqual([])

  expect(await all(raw('{"a":1}\r\n\r\n{"a":2}\r\n'))).toEqual([
    [1, { a: 1 }],
    [3, { a: 2 }],
  ])

  expect(await all(raw('{"a":1}\n{"a":2}'))).toEqual([
    [1, { a: 1 }],
    [2, { a: 2 }],
  ])

  expect(await all(raw('{"a":1}\n{"a":'))).toEqual([
    [1, { a: 1 }],
    [2, undefined],
  ])

  expect(await all(raw('12\n{"a":1}'))).toEqual([
    [1, undefined],
    [2, { a: 1 }],
  ])
})

test('a line can be longer than the buffer, and a character can cross its edge', async () => {
  const long = { text: 'é😀'.repeat(CHUNK) }

  for (const shift of [0, 1, 2, 3]) {
    const edge = { text: `${'x'.repeat(CHUNK - 12 + shift)}😀` }

    expect(await all(raw([edge, long, { a: 1 }].map((r) => JSON.stringify(r)).join('\n')))).toEqual(
      [
        [1, edge],
        [2, long],
        [3, { a: 1 }],
      ],
    )
  }
})

test('zstd files give the same lines, small or streamed, and a cut file ends with a damaged line', async () => {
  const records = [{ a: 1 }, { noise: randomBytes(6 * CHUNK).toString('base64') }, { a: 'é' }]
  const small = write('a.jsonl.zst', [{ a: 1 }, { a: 'é' }])
  const large = write('b.jsonl.zst', [records[0]!, records[1]!, records[1]!, records[2]!])

  expect(await all(small)).toEqual([
    [1, { a: 1 }],
    [2, { a: 'é' }],
  ])

  expect(readFileSync(large).length).toBeGreaterThan(1 << 20)

  expect(await all(large)).toEqual([
    [1, records[0]],
    [2, records[1]],
    [3, records[1]],
    [4, records[2]],
  ])

  writeFileSync(large, readFileSync(large).subarray(0, -300_000))

  expect((await all(large)).at(-1)![1]).toBeUndefined()

  // The end of a small file can be missing too. What is there still counts.
  const cut = write('d.jsonl.zst', [{ a: 1 }, { noise: randomBytes(300_000).toString('base64') }])
  writeFileSync(cut, readFileSync(cut).subarray(0, -50_000))

  expect(await all(cut)).toEqual([
    [1, { a: 1 }],
    [2, undefined],
  ])

  for (const size of [1, 1 << 21])
    await expect(all(raw('no zstd'.repeat(size), 'c.jsonl.zst'))).rejects.toThrow(
      'Unknown frame descriptor',
    )
})

test('a skim answers from the start of a line, sees the whole line, or leaves it to the parser', async () => {
  const skim: Skim = (head, bytes) => {
    if (head.startsWith('{"type":"skip"')) return NOTHING
    if (head.startsWith('{"type":"short"')) return { short: true }
    if (head.startsWith('{"type":"whole"') && bytes) return { size: bytes.length }
  }

  const line = (type: string, size: number) => JSON.stringify({ type, text: 'x'.repeat(size) })

  for (const size of [2000, 3 * CHUNK]) {
    const lines = [
      line('skip', size),
      line('short', size),
      line('whole', size),
      line('other', size),
      line('skip', 1),
    ]

    const expected = [
      [2, { short: true }],
      [3, { size: lines[2]!.length }],
      [4, JSON.parse(lines[3]!)],
      [5, { type: 'skip', text: 'x' }],
    ]

    expect(await all(raw(lines.join('\n')), skim)).toEqual(expected)

    // A cut line is damaged, also when nobody needs it. The app can go on after it,
    // on a new line or on the same one.
    const cut = lines[0]!.slice(0, -10)

    expect(await all(raw(`${cut}\n${lines[1]}`), skim)).toEqual([
      [1, undefined],
      [2, { short: true }],
    ])

    expect(await all(raw(`${lines[1]}\r\n${cut}`), skim)).toEqual([
      [1, { short: true }],
      [2, undefined],
    ])

    expect(await all(raw(`${cut}${line('short', 1)}\n${lines[1]}`), skim)).toEqual([
      [1, undefined],
      [2, { short: true }],
    ])
  }
})

// Text that looks like a record, a key, or the end of a line, with the
// characters that JSON escapes.
const TRAPS = [
  '"origin":{"kind":"human"}',
  '","origin":{"kind":"human"},"x":"',
  '"}]},"uuid":"x"',
  ',"entrypoint":"sdk-cli","cwd":"/wrong","sessionId":"wrong","version":"0"}',
  '\\',
  '\\"',
  '\\\\",',
  '{"type":"user","message":{"role":"user","content":[{"type":"text","text":"[Request interrupted by user]"}]}}',
  '"type":"text"',
  '"interruptedMessageId":"x"',
  "The user doesn't want to proceed with this tool use",
  '\n\r\t\u2028',
  '継続 😀',
  '}\n',
  '"item":{"type":"CommandExecution"',
  'skills/a/SKILL.md',
]

test('Claude Code: text inside a skimmed line never looks like a field', async () => {
  const start = { parentUuid: null, isSidechain: false }

  const details = {
    userType: 'external',
    entrypoint: 'cli',
    cwd: 'C:\\p "q" é',
    sessionId: 's1',
    version: '2.1.0',
    gitBranch: 'main',
  }

  const end = (s: number, extra = {}) => ({ uuid: 'u', timestamp: at(s), ...extra, ...details })

  const result = (s: number, content: unknown, extra = {}, more: object[] = [], error = {}) => ({
    ...start,
    promptId: 'p',
    type: 'user',
    message: {
      role: 'user',
      content: [{ tool_use_id: 't1', type: 'tool_result', content, ...error }, ...more],
    },
    ...end(s, extra),
  })

  const attachment = (s: number, a: object, extra = {}) => ({
    ...start,
    attachment: a,
    type: 'attachment',
    ...end(s),
    ...extra,
  })

  const records: object[] = [
    {
      ...start,
      message: {
        id: 'm1',
        role: 'assistant',
        content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: {} }],
      },
      type: 'assistant',
      ...end(0),
    },
  ]

  for (const [i, trap] of TRAPS.entries()) {
    const text = PAD + trap
    const s = 10 * i + 1

    records.push(
      result(s, text, {
        toolUseResult: { type: 'text', file: { content: text } },
        permissionDecision: { origin: { host: trap } },
      }),
      result(s + 1, [{ type: 'text', text }]),
      result(s + 2, trap + PAD, {}, [], { is_error: true }),
      attachment(s + 3, { type: 'hook_success', stdout: text }),
      attachment(
        s + 4,
        { type: 'hook_success', stdout: text, entrypoint: 'sdk-cli' },
        { toolLimits: { tools: [trap], entrypoint: 'sdk-cli' } },
      ),
      {
        type: 'api-request-blob',
        sessionId: 's1',
        hash: 'h',
        message: { role: 'user', content: text, version: '9' },
      },
      {
        type: 'api-request-shape',
        sessionId: 's1',
        timestamp: at(s),
        version: '2.1.0',
        shape: { text, cwd: '/wrong' },
      },
    )
  }

  const session = await sameAsParsed(readClaude, 's.jsonl', records)

  expect(session).toMatchObject({
    id: 's1',
    project: details.cwd,
    version: '2.1.0',
    surface: 'terminal',
    kind: 'main',
    badLines: 0,
  })

  expect(session.events.map((e) => e.type)).toEqual(['agent', 'refused'])

  // The rare lines that look like plain output but are more.
  const rare = await sameAsParsed(readClaude, 's.jsonl', [
    result(1, PAD, { origin: { kind: 'human' } }),
    result(2, PAD, { interruptedMessageId: 'x' }),
    result(3, PAD, {}, [{ type: 'text', text: '[Request interrupted by user]' }]),
    result(4, PAD, { origin: { kind: 'task-notification' } }),
    attachment(5, { type: 'queued_command', prompt: PAD, origin: { kind: 'human' } }),
    attachment(6, { type: 'instructions', files: [{ content: PAD }] }),
    { ...result(7, PAD), entrypoint: 'sdk-cli' },
  ])

  expect(rare.events.map((e) => e.type)).toEqual([
    'human',
    'turn_stop',
    'turn_stop',
    'auto',
    'human',
  ])

  expect(rare).toMatchObject({ instructionChars: PAD.length, kind: 'automatic' })
})

test('Codex: a skim keeps every line that matters', async () => {
  const payload = (s: number, type: string, p: object) => ({
    timestamp: at(s),
    ordinal: s,
    type,
    payload: p,
  })

  const message = (s: number, text: string, role = 'user') =>
    payload(s, 'response_item', {
      type: 'message',
      id: 'i',
      role,
      content: [{ type: 'input_text', text }],
    })

  const item = (s: number, i: object) =>
    payload(s, 'event_msg', { type: 'item_completed', thread_id: 't', turn_id: 'u', item: i })
  const records: object[] = [x.meta(), payload(1, 'event_msg', { type: 'task_started' })]

  for (const [i, trap] of TRAPS.entries()) {
    const text = PAD + trap
    const s = 10 * i + 2

    records.push(
      payload(s, 'response_item', { type: 'function_call_output', call_id: 'c', output: text }),
      payload(s, 'world_state', { text }),
      payload(s, 'event_msg', { type: 'agent_reasoning', text }),
      message(s, trap + PAD),
      message(s, trap + PAD, 'assistant'),
      item(s, {
        type: 'McpToolCall',
        id: `mcp${i}`,
        server: 'dócs 😀',
        tool: 'find',
        arguments: { text },
        result: { server: trap },
      }),
      item(s, {
        type: 'CommandExecution',
        id: 'e',
        command: ['cat', trap],
        aggregated_output: text,
      }),
      payload(s + 1, 'compacted', {
        message: '',
        replacement_history: [{ type: 'message', text }],
      }),
    )
  }

  records.push(
    message(900, `<skill>\n<name>b</name>\n<path>/skills/b/SKILL.md</path>${PAD}`),
    message(901, `# AGENTS.md instructions for /p\n<INSTRUCTIONS>${PAD}</INSTRUCTIONS>`),
    message(902, `\n<skill>\n<name>no</name>\n<path>/SKILL.md</path>${PAD}`),
    item(903, { type: 'UserMessage', content: [{ type: 'text', text: PAD }] }),
    payload(904, 'event_msg', { type: 'task_complete', last_agent_message: PAD }),
  )

  const session = await sameAsParsed(readCodex, 'rollout-1.jsonl', records)

  expect([...session.skillsUsed]).toEqual(['a', 'b'])
  expect(session).toMatchObject({ badLines: 0, instructionChars: PAD.length })
  expect(session.calls!.filter((call) => call.server === 'dócs 😀')).toHaveLength(TRAPS.length)
  expect(session.events.filter((e) => e.type === 'compacted')).toHaveLength(TRAPS.length)

  const shell = await sameAsParsed(readCodex, 'rollout-2.jsonl', [
    x.meta(),
    x.start(1),
    message(2, `<user_shell_command>\n${PAD}</user_shell_command>`),
    x.abort(3),
    x.human(4, 'hi'),
  ])

  expect(shell.events.map((e) => e.type)).toEqual(['human'])
})

test('one record with an unknown form costs one line, not the chat', async () => {
  const odd = { type: 'event_msg', payload: { type: 'agent_message', message: [{ text: 'x' }] } }

  const session = await readCodex(
    write('s.jsonl', [x.meta(), { timestamp: at(1), ...odd }, x.human(2, 'still here')]),
  )

  expect(session.badLines).toBe(1)
  expect(session.events).toMatchObject([{ type: 'human', text: 'still here' }])
})

test('Codex: a last message that is not a text is no text', async () => {
  const done = { type: 'event_msg', payload: { type: 'task_complete', last_agent_message: [1] } }

  const session = await readCodex(
    write('s.jsonl', [x.meta(), x.human(1, 'hi'), { timestamp: at(2), ...done }]),
  )

  expect(session.events.at(-1)).toMatchObject({ type: 'turn_end', lastText: '' })
})

test('Copilot CLI: the output of a tool matters only when it is a refusal', async () => {
  const done = (s: number, content: string, error?: object) => ({
    type: 'tool.execution_complete',
    data: { toolCallId: 't', success: !error, result: { content }, error },
    id: 'i',
    timestamp: at(s),
  })

  const session = await sameAsParsed(readCopilot, 'events.jsonl', [
    done(1, PAD),
    done(2, `${PAD}The user rejected this tool call`),
    done(3, PAD, { message: 'The user rejected this tool call.' }),
  ])

  expect(session.events.map((e) => [e.type, e.at])).toEqual([['refused', Date.parse(at(3))]])
})
