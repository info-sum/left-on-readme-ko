import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'

export const T0 = Date.parse('2026-12-01T10:00:00.000Z')
export const at = (seconds: number) => new Date(T0 + seconds * 1000).toISOString()

export function write(name: string, records: (object | string)[]): string {
  const file = join(mkdtempSync(join(tmpdir(), 'lor-')), name)
  mkdirSync(dirname(file), { recursive: true })

  const text = `${records.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n')}\n`
  writeFileSync(file, file.endsWith('.zst') ? zstdCompressSync(text) : text)

  return file
}

let n = 0
const common = { sessionId: 's1', cwd: '/p', version: '2.1.0', entrypoint: 'cli' }

export const c = {
  human: (s: number, text: string, extra = {}) => ({
    ...common,
    type: 'user',
    timestamp: at(s),
    origin: { kind: 'human' },
    promptSource: 'typed',
    message: { role: 'user', content: text },
    ...extra,
  }),
  auto: (s: number) => ({
    ...common,
    type: 'user',
    timestamp: at(s),
    origin: { kind: 'task-notification' },
    message: { role: 'user', content: '<task-notification>' },
  }),
  tool: (s: number, name = 'Bash', input: object = { command: 'ls' }, extra = {}) => ({
    ...common,
    type: 'assistant',
    timestamp: at(s),
    message: {
      id: `m${n++}`,
      stop_reason: 'tool_use',
      content: [{ type: 'tool_use', name, input }],
    },
    ...extra,
  }),
  result: (s: number) => ({
    ...common,
    type: 'user',
    timestamp: at(s),
    message: { role: 'user', content: [{ type: 'tool_result', content: 'ok' }] },
  }),
  end: (s: number, text: string, extra = {}) => ({
    ...common,
    type: 'assistant',
    timestamp: at(s),
    message: { id: `m${n++}`, stop_reason: 'end_turn', content: [{ type: 'text', text }] },
    ...extra,
  }),
  use: (s: number, id: string, name: string, message = 'batch') => ({
    ...common,
    type: 'assistant',
    timestamp: at(s),
    message: {
      id: message,
      stop_reason: 'tool_use',
      content: [{ type: 'tool_use', id, name, input: {} }],
    },
  }),
  refuse: (
    s: number,
    id: string,
    text = "The user doesn't want to proceed with this tool use. STOP.",
  ) => ({
    ...common,
    type: 'user',
    timestamp: at(s),
    toolDenialKind: 'user-rejected',
    message: {
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: id, is_error: true, content: text }],
    },
  }),
  compact: (s: number, trigger = 'auto') => ({
    ...common,
    type: 'system',
    subtype: 'compact_boundary',
    timestamp: at(s),
    compactMetadata: { trigger },
  }),
  stop: (s: number) => ({
    ...common,
    type: 'user',
    timestamp: at(s),
    interruptedMessageId: 'x',
    message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] },
  }),
}

export const x = {
  meta: (source: unknown = 'cli', originator = 'codex_cli_rs') => ({
    timestamp: at(0),
    type: 'session_meta',
    payload: { id: 'cx1', cwd: '/p', source, originator, cli_version: '0.149' },
  }),
  human: (s: number, text: string) => ({
    timestamp: at(s),
    type: 'event_msg',
    payload: {
      type: 'item_completed',
      item: { type: 'UserMessage', content: [{ type: 'text', text }] },
    },
  }),
  oldHuman: (s: number, message: string) => ({
    timestamp: at(s),
    type: 'event_msg',
    payload: { type: 'user_message', message },
  }),
  agent: (s: number, text: string) => ({
    timestamp: at(s),
    type: 'event_msg',
    payload: {
      type: 'item_completed',
      item: { type: 'AgentMessage', content: [{ type: 'Text', text }] },
    },
  }),
  call: (s: number, args = '{}') => ({
    timestamp: at(s),
    type: 'response_item',
    payload: { type: 'function_call', name: 'exec', arguments: args },
  }),
  end: (s: number, last_agent_message: string) => ({
    timestamp: at(s),
    type: 'event_msg',
    payload: { type: 'task_complete', last_agent_message },
  }),
  start: (s: number) => ({
    timestamp: at(s),
    type: 'event_msg',
    payload: { type: 'task_started' },
  }),
  abort: (s: number, reason = 'interrupted') => ({
    timestamp: at(s),
    type: 'event_msg',
    payload: { type: 'turn_aborted', reason },
  }),
}
