import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from 'vitest'
import { ASK_AGENT } from '../src/house-rules/ask-agent.ts'
import { readClaude } from '../src/logs/claude.ts'
import { readCodex } from '../src/logs/codex.ts'
import { readCopilot } from '../src/logs/copilot.ts'
import { defaultRoots, skillFolders } from '../src/logs/folders.ts'
import { readGemini } from '../src/logs/gemini.ts'
import { readGrok } from '../src/logs/grok.ts'
import { readOpencode } from '../src/logs/opencode.ts'
import { measureReplies } from '../src/metrics/replies.ts'
import { AGENT_IDS, AGENTS, RULE_WRITERS } from '../src/shared/agents.ts'
import { decode, encode } from '../src/shared/friend-code.ts'
import type { Session } from '../src/shared/types.ts'
import { at, c, T0, write, x } from './helpers.ts'

const kinds = (s: Session) =>
  s.events.map((e) => {
    if (e.type !== 'turn_stop') return e.type
    return e.byPerson ? 'stopped' : 'failed'
  })

function opencode(messages: [message: object, parts: object[]][], permission?: object[]) {
  const file = join(mkdtempSync(join(tmpdir(), 'lor-')), 'opencode.db')
  const db = new DatabaseSync(file)

  db.exec(
    'create table session (id, parent_id, directory, version, permission); create table message (id, session_id, data); create table part (id, message_id, session_id, data)',
  )

  db.prepare('insert into session values (?, null, ?, ?, ?)').run(
    's',
    '/p',
    '1',
    permission ? JSON.stringify(permission) : null,
  )

  messages.forEach(([message, parts], i) => {
    db.prepare('insert into message values (?, ?, ?)').run(`m${i}`, 's', JSON.stringify(message))

    const insertPart = db.prepare('insert into part values (?, ?, ?, ?)')

    for (const [j, part] of parts.entries()) {
      insertPart.run(`p${i}-${j}`, `m${i}`, 's', JSON.stringify(part))
    }
  })

  db.close()

  return readOpencode(file).then(([session]) => session!)
}

const said = (created: number) => ({ role: 'user', time: { created } })

const answer = (created: number, completed?: number, more = {}) => ({
  role: 'assistant',
  time: { created, completed },
  finish: 'stop',
  ...more,
})

const text = (value: string, end = 0) => ({ type: 'text', text: value, time: { start: 0, end } })

test('OpenCode: a message sent during an answer is waiting, and the order is the time', async () => {
  const s = await opencode([
    [said(1), [text('hi')]],
    [answer(2, 9), [text('Done.', 8)]],
    [said(5), [text('and this')]],
  ])

  expect(kinds(s)).toEqual(['human', 'human', 'agent', 'turn_end'])
  expect(s.events[1]).toMatchObject({ text: 'and this', queued: true })
})

test('OpenCode: an answer without an end time did not finish', async () => {
  expect(
    kinds(
      await opencode([
        [said(1), [text('hi')]],
        [answer(2), [text('Done.', 8)]],
      ]),
    ),
  ).toEqual(['human', 'agent', 'failed'])
})

test('OpenCode: refusals, stops, and errors are different', async () => {
  const refused = {
    type: 'tool',
    tool: 'bash',
    state: {
      status: 'error',
      error: 'The user rejected permission to use this specific tool call.',
      time: { start: 3, end: 6 },
    },
  }

  const s = await opencode([
    [said(1), [text('hi')]],
    [answer(2, 6, { finish: 'tool-calls' }), [refused]],
    [answer(7, 8, { finish: undefined, error: { name: 'MessageAbortedError' } }), []],
    [answer(9, 10, { error: { name: 'APIError' } }), []],
  ])

  expect(kinds(s)).toEqual(['human', 'agent', 'refused', 'stopped', 'failed'])
})

test('OpenCode: a script is not a conversation', async () => {
  expect(
    (await opencode([[said(1), [text('hi')]]], [{ permission: 'question', action: 'deny' }])).kind,
  ).toBe('automatic')
})

const g = {
  user: (s: number, content: string) => ({
    id: `u${s}`,
    timestamp: at(s),
    type: 'user',
    content: [{ text: content }],
  }),
  model: (s: number, content: string, more = {}) => ({
    id: `g${s}`,
    timestamp: at(s),
    type: 'gemini',
    content,
    ...more,
  }),
  stop: (s: number) => ({
    id: `i${s}`,
    timestamp: at(s),
    type: 'info',
    content: 'Request cancelled.',
  }),
}

function gemini(records: object[], typed: [second: number, message: string, session?: string][]) {
  const file = write('p/chats/session-1.jsonl', [{ sessionId: 'a' }, ...records])

  writeFileSync(
    join(dirname(dirname(file)), 'logs.json'),
    JSON.stringify(
      typed.map(([s, message, sessionId = 'a']) => ({
        sessionId,
        type: 'user',
        message,
        timestamp: at(s),
      })),
    ),
  )

  return readGemini(file)
}

test('Gemini CLI: only messages from the list of typed prompts count', async () => {
  const s = await gemini(
    [
      g.user(1, 'hi'),
      g.model(2, 'Hello.'),
      g.user(3, 'System: Please continue.'),
      g.user(5, 'Analyze this folder'),
    ],
    [
      [1, 'hi'],
      [5, '/init'],
    ],
  )

  expect(kinds(s)).toEqual(['human', 'agent', 'turn_end', 'failed', 'failed'])
})

test('Gemini CLI: older versions save prompts under a new id after a chat is opened again', async () => {
  const s = await gemini(
    [g.user(1, 'hi'), g.model(2, 'Hello.'), g.user(50, 'hi again'), g.user(90, 'late')],
    [
      [1, 'hi'],
      [50, 'hi again', 'b'],
      [80, 'late', 'b'],
    ],
  )

  expect(kinds(s)).toEqual(['human', 'agent', 'turn_end', 'human', 'failed'])
})

test('Gemini CLI: a refusal is not a stop, and one stop counts once', async () => {
  const call = (s: number, why: string) =>
    g.model(s, '', {
      toolCalls: [
        {
          name: 'run_shell_command',
          status: 'cancelled',
          timestamp: at(s + 1),
          result: [{ error: `Reason: ${why}` }],
        },
      ],
    })

  const s = await gemini(
    [
      g.user(1, 'hi'),
      call(2, 'User denied execution.'),
      call(5, 'User cancelled operation'),
      g.stop(6),
      call(8, 'Operation cancelled'),
    ],
    [[1, 'hi']],
  )

  expect(kinds(s)).toEqual(['human', 'agent', 'refused', 'agent', 'stopped', 'agent', 'stopped'])
})

test('Gemini CLI: a message that is saved again keeps its place', async () => {
  const s = await gemini(
    [
      g.user(1, 'hi'),
      g.model(2, 'I will run it.'),
      g.user(9, 'ok'),
      g.model(2, 'I will run it.', { toolCalls: [{ name: 'x', status: 'success' }] }),
    ],
    [
      [1, 'hi'],
      [9, 'ok'],
    ],
  )

  expect(kinds(s)).toEqual(['human', 'agent', 'human'])
})

test('Gemini CLI: without the list of typed prompts, the log is skipped', async () => {
  expect((await gemini([g.user(1, 'hi'), g.model(2, 'Hello.')], [])).unreadable).toBeTruthy()
})

const p = (s: number, type: string, data: object = {}, more = {}) => ({
  type,
  timestamp: at(s),
  data,
  ...more,
})

const copilot = (records: object[]) => readCopilot(write('id/events.jsonl', records))

test('Copilot CLI: typed, waiting, and script messages', async () => {
  expect((await copilot([p(1, 'user.message', { content: 'hi', delivery: 'idle' })])).kind).toBe(
    'automatic',
  )

  const s = await copilot([
    p(1, 'user.message', { content: 'hi', delivery: 'idle', clientTurnId: 't' }),
    p(2, 'user.message', { content: 'more', delivery: 'queued' }),
    p(3, 'assistant.message', { content: 'Sub' }, { agentId: 'x' }),
    p(4, 'assistant.message', { content: 'Done.' }),
  ])

  expect(kinds(s)).toEqual(['human', 'human', 'agent', 'turn_end'])
  expect(s.events[1]).toMatchObject({ queued: true })
})

test('Copilot CLI: an older log needs proof of a person', async () => {
  const old = (s: number) => p(s, 'user.message', { content: 'hi' })
  expect((await copilot([old(1)])).unreadable).toBeTruthy()
  expect(kinds(await copilot([old(1), old(9)]))).toEqual(['human', 'human'])

  expect(
    kinds(
      await copilot([
        old(1),
        p(2, 'abort', { reason: 'user initiated' }),
        p(2, 'abort', { reason: 'user initiated' }),
      ]),
    ),
  ).toEqual(['human', 'stopped'])
})

test('Copilot CLI: a refusal has the name of its action, and a blocked action is not a refusal', async () => {
  const ask = p(2, 'assistant.message', {
    messageId: 'm',
    toolRequests: [
      { toolCallId: 'c', name: 'bash' },
      { toolCallId: 'd', name: 'bash' },
    ],
  })

  const failed = (s: number, toolCallId: string, message: string) =>
    p(s, 'tool.execution_complete', { toolCallId, success: false, error: { message } })

  const s = await copilot([
    p(1, 'user.message', { content: 'hi', delivery: 'idle', clientTurnId: 't' }),
    ask,
    failed(3, 'c', 'The user rejected this tool call.'),
    failed(4, 'd', 'Permission denied'),
  ])

  expect(kinds(s)).toEqual(['human', 'agent', 'refused'])
  expect(s.events[2]).toMatchObject({ tool: 'bash', batch: 'm' })
})

const k = (s: number, sessionUpdate: string, more = {}) => ({
  timestamp: 0,
  params: { update: { sessionUpdate, ...more }, _meta: { agentTimestampMs: T0 + s * 1000 } },
})

const chunk = (s: number, who: string, value: string, meta = {}) =>
  k(s, `${who}_message_chunk`, { content: { text: value }, _meta: meta })

function grok(records: object[], summary: object = {}, events: object[] = []) {
  const file = write('id/updates.jsonl', records)

  writeFileSync(
    join(dirname(file), 'summary.json'),
    JSON.stringify({ info: { cwd: '/p' }, ...summary }),
  )

  writeFileSync(
    join(dirname(file), 'events.jsonl'),
    events.map((e) => JSON.stringify(e)).join('\n'),
  )

  return readGrok(file)
}

test('Grok Build: parts of one message are one message, and app messages are not typed', async () => {
  const s = await grok([
    chunk(1, 'user', 'hi ', { promptIndex: 0 }),
    chunk(1, 'user', 'you', { promptIndex: 0 }),
    chunk(2, 'agent', 'Hel'),
    chunk(3, 'agent', 'lo.'),
    k(3, 'turn_completed', { stop_reason: 'end_turn' }),
    chunk(4, 'user', 'task done', { promptIndex: 1, syntheticPrompt: true }),
  ])

  expect(kinds(s)).toEqual(['human', 'agent', 'agent', 'turn_end', 'auto'])
  expect(s.events[0]).toMatchObject({ text: 'hi you' })
  expect(s.events[3]).toMatchObject({ lastText: 'Hello.' })
})

test('Grok Build: only a person counts as the reason for a stop', async () => {
  const cancelled = (why: string) =>
    grok(
      [
        chunk(1, 'user', 'hi', { promptIndex: 0 }),
        k(3, 'turn_completed', { stop_reason: 'cancelled' }),
      ],
      {},
      [{ ts: at(3), type: 'turn_ended', outcome: 'cancelled', cancellation_category: why }],
    )

  expect(kinds(await cancelled('mid_turn_abort'))).toEqual(['human', 'stopped'])
  expect(kinds(await cancelled('max_turns'))).toEqual(['human', 'failed'])
  expect((await grok([], { session_kind: 'headless' })).kind).toBe('automatic')
  expect((await grok([], { session_kind: 'fork' })).kind).toBe('main')
})

test('a command after ! is not a message, and it does not change the wait', async () => {
  const claude = await readClaude(
    write('a.jsonl', [
      c.human(0, 'hi'),
      c.end(1, 'Hello.'),
      c.human(5, '<bash-input>ls</bash-input>'),
      c.human(9, 'ok'),
    ]),
  )

  const shell = {
    timestamp: at(5),
    type: 'response_item',
    payload: { type: 'message', role: 'user', content: [{ text: '<user_shell_command>ls' }] },
  }

  const codex = await readCodex(
    write('rollout-a.jsonl', [
      x.meta(),
      x.start(0),
      x.human(0, 'hi'),
      x.agent(1, 'Hello.'),
      x.end(1, 'Hello.'),
      x.start(5),
      shell,
      x.end(5, ''),
      x.start(9),
      x.human(9, 'ok'),
    ]),
  )

  const typed = (s: number, value: string, index?: number, inner = {}) =>
    k(s, 'user_message_chunk', {
      content: { text: value, ...inner },
      _meta: { promptIndex: index },
    })

  const end = (s: number) => k(s, 'turn_completed', { stop_reason: 'end_turn' })

  const sessions = [
    claude,
    codex,
    await opencode([
      [said(T0), [text('hi')]],
      [answer(T0, T0 + 1000, { parentID: 'm0' }), [text('Hello.', T0 + 1000)]],
      [
        said(T0 + 5000),
        [{ ...text('The following tool was executed by the user'), synthetic: true }],
      ],
      [
        answer(T0 + 5000, T0 + 5001, { parentID: 'm2' }),
        [
          {
            type: 'tool',
            tool: 'bash',
            state: { status: 'completed', time: { start: T0 + 5000, end: T0 + 5001 } },
          },
        ],
      ],
      [said(T0 + 9000), [text('ok')]],
    ]),
    await gemini(
      [
        g.user(0, 'hi'),
        g.model(1, 'Hello.'),
        g.user(5, 'I ran the following shell command:\n```sh\nssh a@b\n```'),
        g.user(9, 'ok'),
      ],
      [
        [0, 'hi'],
        [5, 'ssh a@b'],
        [9, 'ok'],
      ],
    ),
    await grok([
      typed(0, 'hi', 0),
      chunk(1, 'agent', 'Hello.'),
      end(1),
      typed(5, 'ls', undefined, { _meta: { bash_command: 'ls' } }),
      k(5, 'tool_call', { toolCallId: 'c' }),
      end(6),
      typed(9, 'ok', 1),
    ]),
  ]

  for (const s of sessions) {
    const replies = measureReplies([s], T0 + 10_000)

    expect([
      s.agent,
      s.events.filter((e) => e.type === 'human').length,
      replies.yours.map((v) => v.ms),
      replies.agents.map((v) => v.ms),
    ]).toEqual([s.agent, 2, [8000], [1000]])
  }
})

test('Gemini: a ! command is not a message, also when the next message starts in the same moment', async () => {
  const shell = g.user(6, 'I ran the following shell command:\n```sh\nssh a@b\n```')
  const read = (at: number) => g.user(at, 'read a.txt changed')

  const session = await gemini(
    [g.user(0, 'hi'), read(5), shell, read(7)],
    [
      [0, 'hi'],
      [5, 'ssh a@b'],
      [6, 'read @a.txt'],
    ],
  )

  expect(session.events.flatMap((e) => (e.type === 'human' ? [e.text] : []))).toEqual([
    'hi',
    'read @a.txt',
  ])
})

test('folders: some variables name the parent folder', () => {
  const roots = defaultRoots({ XDG_DATA_HOME: '/x', GEMINI_CLI_HOME: '/y', COPILOT_HOME: '/z' })
  expect([roots.opencode, roots.gemini, roots.copilot]).toEqual(['/x/opencode', '/y/.gemini', '/z'])
  expect(skillFolders({ XDG_CONFIG_HOME: '/c' }).opencode).toBe('/c/opencode/skills')
})

test('OpenCode: a database that is locked for a moment is still read', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'lor-')), 'opencode.db')

  new DatabaseSync(file).exec(
    'create table session (id, parent_id, directory, version, permission); create table message (id, session_id, data); create table part (id, message_id, session_id, data)',
  )

  const lock = `
    const db = new (require('node:sqlite').DatabaseSync)(process.argv[1])
    db.exec('BEGIN EXCLUSIVE')
    console.log('locked')
    setTimeout(() => db.exec('COMMIT'), 300)`

  const other = spawn(process.execPath, ['--no-warnings', '-e', lock, file])

  await once(other.stdout, 'data')

  expect(await readOpencode(file)).toEqual([])
})

test('every agent works in a code, and only rule writers can be started', () => {
  expect(Object.keys(ASK_AGENT)).toEqual(RULE_WRITERS)

  for (const agent of AGENT_IDS) {
    const facts = decode(
      encode({ agent, conversations: 3, type: 'Ghost', fights: 1, forgot: 2, leftOnRead: 0 }),
    )

    expect(facts).toMatchObject({ agent, conversations: 3 })
    expect(facts?.forgot).toBe(AGENTS[agent].logsForgetting ? 2 : undefined)
  }
})
