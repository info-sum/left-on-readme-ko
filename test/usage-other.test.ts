import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from 'vitest'
import { readCopilot } from '../src/logs/copilot.ts'
import { readGemini } from '../src/logs/gemini.ts'
import { readGrok } from '../src/logs/grok.ts'
import { readOpencode } from '../src/logs/opencode.ts'
import { at, T0, write } from './helpers.ts'

test('Gemini: a rewritten message counts once, including cached input and thoughts only once', async () => {
  const message = {
    type: 'gemini',
    id: 'a',
    model: 'gemini',
    timestamp: at(0),
    tokens: { input: 10, cached: 4, output: 2, thoughts: 3, total: 15 },
  }

  const tool = { id: 'c', name: 'find_symbol', displayName: 'find_symbol (serena MCP Server)' }

  const session = await readGemini(
    write('p/chats/session-1.jsonl', [
      { sessionId: 's' },
      { ...message, toolCalls: [tool] },
      {
        ...message,
        toolCalls: [
          { ...tool, status: 'error' },
          { id: 'd', name: 'activate_skill', args: { name: 'review' }, status: 'success' },
        ],
      },
      { ...message, id: 'b', tokens: { total: 19 } },
      { ...message, id: 'u', type: 'user', content: [{ functionResponse: { id: 'c' } }] },
    ]),
  )

  expect(session.calls).toEqual([{ id: 'c', server: 'serena' }, { id: 'd' }])
  expect([...session.skillsUsed]).toEqual(['review'])

  expect(session.usage).toEqual([
    { id: 'a', at: T0, model: 'gemini', input: 6, read: 4, output: 5 },
    { id: 'b', at: T0, model: 'gemini', input: 0, read: 0, output: 0, unpriced: 19 },
  ])
})

test('OpenCode: use message totals, not step copies, to account for both reasoning formats', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'lor-')), 'opencode.db')
  const db = new DatabaseSync(file)

  db.exec(`create table session (id, parent_id, directory, version, permission);
    create table message (id, session_id, data); create table part (id, message_id, data);
    insert into session values ('s', 'parent', '/p', '1', null)`)

  const tokens = { input: 10, output: 8, reasoning: 5, cache: { read: 20, write: 2 } }
  const message = db.prepare("insert into message values (?, 's', ?)")
  const part = db.prepare('insert into part values (?, ?, ?)')

  for (const total of [40, 45]) {
    message.run(
      `m${total}`,
      JSON.stringify({
        role: 'assistant',
        time: { created: T0 },
        modelID: 'model',
        tokens: { ...tokens, total },
      }),
    )

    part.run(
      `step${total}`,
      `m${total}`,
      JSON.stringify({ type: 'step-finish', tokens: { ...tokens, total } }),
    )
  }

  const tool = {
    type: 'tool',
    callID: 'REDACTED',
    state: { status: 'completed', input: { name: 'review' } },
  }

  part.run('p1', 'm40', JSON.stringify({ ...tool, tool: 'skill' }))
  part.run('p2', 'm40', JSON.stringify({ ...tool, tool: 'mcp__docs__search' }))
  db.close()

  const [session] = await readOpencode(file)
  expect(session?.events).toEqual([])
  expect(session?.calls).toEqual([{ id: 'p1' }, { id: 'p2', server: 'docs' }])
  expect(session?.skillsUsed).toEqual(new Set(['review']))

  expect(session?.usage).toEqual([
    { id: `at:${T0}`, at: T0, model: 'model', input: 10, output: 8, read: 20, unpriced: 2 },
    { id: `at:${T0}`, at: T0, model: 'model', input: 10, output: 13, read: 20, unpriced: 2 },
  ])
})

test('Copilot: only requests create calls and only shutdown metrics supply complete usage', async () => {
  const event = (type: string, data: object) => ({ type, timestamp: at(0), data })

  const request = event('assistant.message', {
    outputTokens: 8,
    toolRequests: [{ toolCallId: 'c', name: 'search' }],
  })

  const shutdown = event('session.shutdown', {
    sessionStartTime: T0,
    modelMetrics: {
      first: {
        usage: { inputTokens: 12, outputTokens: 8, cacheReadTokens: 10, cacheWriteTokens: 0 },
      },
      second: {
        usage: { inputTokens: 30, outputTokens: 9, cacheReadTokens: 8, cacheWriteTokens: 2 },
      },
    },
  })

  const session = await readCopilot(
    write('id/events.jsonl', [
      request,
      event('tool.execution_start', { toolCallId: 'c', mcpServerName: 'docs' }),
      event('tool.execution_complete', { toolCallId: 'c', success: true }),
      event('tool.execution_start', { toolCallId: 'other' }),
      event('skill.invoked', { name: 'review' }),
      shutdown,
      shutdown,
    ]),
  )

  expect(session.calls).toEqual([{ id: 'c', server: 'docs' }])
  expect([...session.skillsUsed]).toEqual(['review'])

  expect(session.usage).toMatchObject([
    { model: 'first', input: 2, read: 10, output: 8 },
    { model: 'second', input: 20, read: 8, output: 9, unpriced: 2 },
  ])

  expect((await readCopilot(write('id/events.jsonl', [request]))).usage).toBeUndefined()
})

test('Grok: tool updates and commands typed directly into the shell are not requests', async () => {
  const update = (sessionUpdate: string, data: object) => ({
    params: { _meta: { agentTimestampMs: T0 }, update: { sessionUpdate, ...data } },
  })

  const call = update('tool_call', {
    toolCallId: 'c',
    _meta: { 'x.ai/tool': { name: 'mcp__docs__search' } },
  })

  const file = write('id/updates.jsonl', [
    call,
    call,
    update('tool_call_update', { toolCallId: 'c', status: 'completed' }),
    update('user_message_chunk', { content: { _meta: { bash_command: 'ls' } } }),
    update('tool_call', { toolCallId: 'shell' }),
  ])

  writeFileSync(join(dirname(file), 'summary.json'), '{}')
  writeFileSync(join(dirname(file), 'events.jsonl'), '')

  expect((await readGrok(file)).calls).toEqual([{ id: 'c', server: 'docs' }])
})
