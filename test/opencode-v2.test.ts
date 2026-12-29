import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from 'vitest'
import { readOpencode } from '../src/logs/opencode.ts'
import type { Event, Session } from '../src/shared/types.ts'
import { T0 } from './helpers.ts'

const OLD = `create table session (id text primary key, parent_id text, directory text, version text, permission text);
  create table message (id text primary key, session_id text, time_created integer, data text);
  create table part (id text primary key, message_id text, session_id text, data text);`

const NEW = `create table session_v2 (id text primary key, parent_id text, directory text, version text);
  create table session_message (id text primary key, session_id text, type text, seq integer, time_created integer, data text);
  create table session_part (message_id text, ordinal integer, type text, time_updated integer, data text);`

type Saved = [
  type: string,
  at: number,
  data?: object,
  parts?: { type: string; at?: number; [key: string]: unknown }[],
  id?: string,
]

/** The records have the form that OpenCode 2.6.7 saved in a test with a pretend model. */
function save(db: DatabaseSync, chat: string, messages: Saved[], parent: string | null = null) {
  db.prepare("insert into session_v2 values (?, ?, '/p', '2.6.7')").run(chat, parent)

  messages.forEach(([type, at, data = {}, parts = [], id = `${chat}-${at}-${type}`], seq) => {
    const { time, ...rest } = data as { time?: object }

    db.prepare('insert into session_message values (?, ?, ?, ?, ?, ?)').run(
      id,
      chat,
      type,
      seq,
      T0 + at,
      JSON.stringify({ ...rest, time: { created: T0 + at, ...time } }),
    )

    for (const [i, { at: updated = at, ...part }] of parts.entries()) {
      db.prepare('insert into session_part values (?, ?, ?, ?, ?)').run(
        id,
        i,
        part.type,
        T0 + updated,
        JSON.stringify(part),
      )
    }
  })
}

const open = (tables: string) => {
  const file = join(mkdtempSync(join(tmpdir(), 'lor-')), 'opencode.db')
  const db = new DatabaseSync(file)

  db.exec(tables)

  return { file, db }
}

const tokens = { input: 60, output: 15, reasoning: 5, cache: { read: 40, write: 2 } }

const done = (at: number, more = {}) => ({
  finish: 'stop',
  model: { id: 'model' },
  tokens,
  time: { streamed: T0 + at, completed: T0 + at },
  ...more,
})

const stopped = (at: number) =>
  done(at, {
    finish: 'error',
    tokens: undefined,
    error: { type: 'aborted', message: 'Step interrupted' },
  })

const text = (value: string, at: number) => ({ type: 'text', text: value, at })

const detailsOf = (e: Event) => {
  if (e.type === 'human') return [e.text, e.queued]
  if (e.type === 'turn_end') return [e.lastText]
  if (e.type === 'turn_stop') return [e.byPerson]

  return e.type === 'refused' ? [e.tool] : []
}

const story = (s: Session) => s.events.map((e) => [e.type, e.at - T0, ...detailsOf(e)])

test('OpenCode 2: answers, stops, refusals, and messages that waited', async () => {
  const { file, db } = open(NEW)

  const tool = (error?: object) => ({
    type: 'tool',
    id: 'call',
    name: 'shell',
    state: error ? { status: 'error', input: {}, error } : { status: 'completed', input: {} },
    time: { created: T0 + 5010, completed: T0 + 5900 },
  })

  save(db, 'a', [
    ['user', 0, { text: 'hi' }],
    ['assistant', 10, done(400), [text('Hello. Shall I?', 390)]],
    ['idle', 410, { outcome: 'succeeded' }],
    ['user', 5000, { text: 'yes' }],
    [
      'assistant',
      5005,
      { ...stopped(5901) },
      [
        text('Let me look.', 5008),
        tool({ type: 'aborted', message: 'The user declined this tool call' }),
      ],
    ],
    ['idle', 5902, { outcome: 'interrupted' }],
    ['user', 8000, { text: 'slow' }],
    ['assistant', 8001, done(9000), [text('Done.', 8999)]],
    ['user', 9007, { text: 'also this' }],
    ['assistant', 9010, stopped(9500)],
    ['idle', 9501, { outcome: 'interrupted' }],
    ['shell', 9600, { command: 'ls' }],
    ['synthetic', 9601, { text: 'The following shell command was executed by the user' }],
    ['compaction', 9700, { status: 'failed', reason: 'manual' }],
    ['compaction', 9800, { status: 'completed', reason: 'manual' }],
  ])

  save(db, 'b', [
    // The server stopped, so there is no mark, and the step goes on later.
    ['user', 0, { text: 'hi' }],
    ['assistant', 10, stopped(20)],
    ['assistant', 30, done(40, { finish: 'tool-calls' }), [tool()]],
    ['idle', 50, { outcome: 'interrupted' }],
  ])

  save(
    db,
    'c',
    [
      ['user', 0, { text: 'a task' }],
      ['assistant', 10, done(20)],
    ],
    'a',
  )

  db.close()

  const [a, b, c] = await readOpencode(file)

  expect(story(a!)).toEqual([
    ['human', 0, 'hi', false],
    ['agent', 390],
    ['turn_end', 400, 'Hello. Shall I?'],
    ['human', 5000, 'yes', false],
    ['agent', 5008],
    ['refused', 5900, 'shell'],
    ['turn_stop', 5901, true],
    ['human', 8000, 'slow', false],
    ['agent', 8999],
    ['turn_end', 9000, 'Done.'],
    ['human', 9007, 'also this', true],
    ['turn_stop', 9500, true],
    ['auto', 9601],
    ['compacted', 9800],
  ])

  expect(a!.usage).toEqual(
    [400, 9000].map((_, i) => ({
      id: `at:${T0 + [10, 8001][i]!}`,
      at: T0 + [10, 8001][i]!,
      model: 'model',
      input: 60,
      output: 20,
      read: 40,
      unpriced: 2,
    })),
  )

  expect(story(b!)).toEqual(
    [
      ['human', 0, 'hi', false],
      ['turn_stop', 20, false],
      ['agent', 5010],
      ['turn_stop', 50, true],
    ].sort((x, y) => Number(x[1]) - Number(y[1])),
  )

  expect([c!.kind, c!.events, c!.usage?.length]).toEqual(['subagent', [], 1])
})

test('OpenCode 2: an upgraded chat counts once, and its new messages are not lost', async () => {
  const { file, db } = open(OLD + NEW)
  const old = { role: 'user', time: { created: T0 } }

  db.exec(
    "insert into session values ('a', null, '/p', '1.19.6', null), ('only old', null, '/p', '1.19.6', null)",
  )

  for (const chat of ['a', 'only old']) {
    db.prepare('insert into message values (?, ?, ?, ?)').run(
      `${chat}1`,
      chat,
      T0,
      JSON.stringify(old),
    )

    db.prepare('insert into part values (?, ?, ?, ?)').run(
      `${chat}p`,
      `${chat}1`,
      chat,
      JSON.stringify({ type: 'text', text: 'old question' }),
    )
  }

  save(db, 'a', [
    ['user', 0, { text: 'old question' }, [], 'a1'],
    ['synthetic', 0, { text: 'a note' }],
    ['user', 9000, { text: 'new question' }],
    ['assistant', 9010, done(9100), [text('Done.', 9100)]],
  ])

  save(db, 'new', [['user', 0, { text: 'hi' }]])
  db.close()

  const sessions = await readOpencode(file)

  expect(sessions.map((s) => [s.id, story(s).filter(([type]) => type !== 'agent')])).toEqual([
    [
      'a',
      [
        ['human', 0, 'old question', false],
        ['human', 9000, 'new question', false],
        ['turn_end', 9100, 'Done.'],
      ],
    ],
    ['only old', [['human', 0, 'old question', false]]],
    ['new', [['human', 0, 'hi', false]]],
  ])

  // A line number points to one message, also when it comes from two tables.
  expect(new Set(sessions[0]!.events.map((e) => `${e.ref.line}${e.type}`)).size).toBe(4)
})

test('OpenCode 2: skills and rejected calls, also with the parts inside the message', async () => {
  const { file, db } = open(NEW.slice(0, NEW.indexOf('create table session_part')))

  const call = (name: string, state: object) => ({
    type: 'tool',
    id: name,
    name,
    state,
    time: { created: T0 + 1 },
  })

  const no = (type: string, message: string) => ({
    status: 'error',
    input: {},
    error: { type, message },
  })

  save(db, 'a', [
    ['user', 0, { text: 'hi' }],
    ['skill', 1, { name: 'review' }],
    [
      'assistant',
      2,
      done(9, {
        content: [
          call('skill', { status: 'completed', input: { id: 'x' }, metadata: { name: 'deploy' } }),
          call('mcp__docs__search', { status: 'completed', input: {} }),
          call('shell', no('permission.rejected', 'use pnpm')),
          call('edit', no('permission.rejected', 'Permission denied: edit')),
          call('question', no('aborted', 'dismissed')),
          call(
            'patch',
            no('tool.execution', 'The user rejected permission to use this specific tool call.'),
          ),
        ],
      }),
    ],
  ])

  db.close()

  const [a] = await readOpencode(file)

  expect([...a!.skillsUsed]).toEqual(['review', 'deploy'])

  expect(a!.calls?.map((x) => x.server)).toEqual([
    undefined,
    'docs',
    undefined,
    undefined,
    undefined,
    undefined,
  ])

  expect(a!.events.flatMap((e) => (e.type === 'refused' ? [e.tool] : []))).toEqual([
    'shell',
    'AskUserQuestion',
    'patch',
  ])
})
