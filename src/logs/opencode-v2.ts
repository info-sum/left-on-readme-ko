import type { DatabaseSync } from 'node:sqlite'
import type { Ref, Session } from '../shared/types.ts'
import { newSession } from './log-reader.ts'
import { addAnswer, type Part, REFUSED, recordTokens, recordTools } from './opencode-answer.ts'

type SessionRow = { id: string; parent_id?: string; directory: string; version: string }

type MessageRow = {
  line: number
  id: string
  type: string
  created: number
  completed?: number
  streamed?: number
  text?: string
  name?: string
  model?: string
  tokens?: string
  finish?: string
  error?: string
  status?: string
  reason?: string
  outcome?: string
}

type PartRow = Part & { id?: string; name?: string; error?: string; message?: string }

const SESSIONS = 'select id, parent_id, directory, version from session_v2 order by id'

const MESSAGE_FIELDS = `
    m.id,
    m.type,
    json_extract(m.data, '$.time.created') as created,
    json_extract(m.data, '$.time.completed') as completed,
    json_extract(m.data, '$.time.streamed') as streamed,
    case when m.type = 'user' then json_extract(m.data, '$.text') end as text,
    json_extract(m.data, '$.name') as name,
    json_extract(m.data, '$.model.id') as model,
    json_extract(m.data, '$.tokens') as tokens,
    json_extract(m.data, '$.finish') as finish,
    json_extract(m.data, '$.error.type') as error,
    json_extract(m.data, '$.status') as status,
    json_extract(m.data, '$.reason') as reason,
    json_extract(m.data, '$.outcome') as outcome`

const MESSAGES = `
  select m.rowid as line, ${MESSAGE_FIELDS}
  from session_message m
  where m.session_id = ?
  order by m.seq`

/**
 * An upgrade copies the old chats and keeps the old tables. The reader for
 * version 1 knows more about those,
 * so we skip the copies.
 */
const MESSAGES_AFTER_UPGRADE = `
  select m.rowid + (select coalesce(max(rowid), 0) from message) as line, ${MESSAGE_FIELDS}
  from session_message m
  where m.session_id = ?
    and not exists (select 1 from message old where old.id = m.id)
    and (
      m.type not in ('synthetic', 'system')
      or m.time_created > (
        select coalesce(max(old.time_created), 0) from message old where old.session_id = m.session_id
      )
    )
  order by m.seq`

const partsFrom = (rows: string) => `
  select
    json_extract(data, '$.type') as type,
    json_extract(data, '$.id') as id,
    json_extract(data, '$.name') as name,
    case when json_extract(data, '$.type') = 'text' then json_extract(data, '$.text') end as text,
    coalesce(
      json_extract(data, '$.state.metadata.name'),
      json_extract(data, '$.state.input.id'),
      json_extract(data, '$.state.input.name')
    ) as skill,
    json_extract(data, '$.state.status') as status,
    json_extract(data, '$.state.error.type') as error,
    json_extract(data, '$.state.error.message') as message,
    json_extract(data, '$.time.created') as start,
    coalesce(json_extract(data, '$.time.completed'), updated) as end
  from (${rows})`

const PARTS = partsFrom(
  'select data, time_updated as updated from session_part where message_id = ? order by ordinal',
)

/** Chats from before October 2026, and copies of old chats, have the parts inside the message. */
const PARTS_IN_MESSAGE = partsFrom(
  "select value as data, null as updated from session_message, json_each(session_message.data, '$.content') where session_message.id = ?",
)

/**
 * OpenCode 2 keeps its chats in new tables of the same file. This adds them
 * to the chats from the old tables.
 */
export function addSecondVersion(
  db: DatabaseSync,
  file: string,
  oldSessions: Session[],
  tables: Set<string>,
): Session[] {
  const messagesOf = db.prepare(tables.has('message') ? MESSAGES_AFTER_UPGRADE : MESSAGES)
  const ownParts = tables.has('session_part') ? db.prepare(PARTS) : undefined
  const partsInMessage = db.prepare(PARTS_IN_MESSAGE)

  const partsOf = (id: string) => {
    const parts = ownParts?.all(id) ?? []
    return (parts.length ? parts : partsInMessage.all(id)) as PartRow[]
  }

  const sessions = new Map(oldSessions.map((session) => [session.id, session]))

  for (const row of db.prepare(SESSIONS).all() as SessionRow[]) {
    const session =
      sessions.get(row.id) ??
      newSession({
        id: row.id,
        agent: 'opencode',
        project: row.directory,
        version: row.version,
        kind: row.parent_id ? 'subagent' : 'main',
        parent: row.parent_id ?? undefined,
      })

    sessions.set(row.id, session)

    const messages = messagesOf.all(row.id) as MessageRow[]
    readMessages(session, `${file}#${row.id}`, messages, partsOf)
  }

  return [...sessions.values()]
}

function readMessages(
  session: Session,
  file: string,
  messages: MessageRow[],
  partsOf: (id: string) => PartRow[],
) {
  /** The last answer since the agent went idle. */
  let answer: MessageRow | undefined

  for (const [i, message] of messages.entries()) {
    const ref = { file, line: message.line }

    if (message.type === 'skill' && message.name) session.skillsUsed.add(message.name)
    if (message.type === 'compaction') readCompaction(session, message, ref)

    if (message.type === 'assistant') {
      const byPerson = isStoppedByPerson(message, messages.slice(i + 1))
      readAnswer(session, message, { ref, parts: partsOf(message.id), byPerson })
      answer = message
    }

    if (session.kind === 'main') readPersonAndApp(session, message, { ref, answer })
    if (message.type === 'user' || message.type === 'idle') answer = undefined
  }

  session.events.sort((a, b) => a.at - b.at)
}

function readCompaction(session: Session, message: MessageRow, ref: Ref) {
  recordTokens(session, message, true)

  if (session.kind !== 'main' || message.status !== 'completed') return

  const manual = message.reason === 'manual'
  session.events.push({ at: message.created, ref, type: 'compacted', manual })
}

/** Messages of the person, and messages that the app adds by itself. */
function readPersonAndApp(
  { events }: Session,
  message: MessageRow,
  { ref, answer }: { ref: Ref; answer?: MessageRow },
) {
  const moment = { at: message.created, ref }

  if (message.type === 'synthetic') events.push({ ...moment, type: 'auto' })

  if (message.type === 'user') {
    const text = message.text?.trim()

    if (text) events.push({ ...moment, type: 'human', text, queued: isQueued(message, answer) })
    else events.push({ ...moment, type: 'auto' })
  }

  // A stop between two steps leaves no error in the answer.
  const isStop = message.type === 'idle' && message.outcome === 'interrupted'

  if (isStop && answer && !answer.error) {
    events.push({ ...moment, type: 'turn_stop', byPerson: true })
  }
}

/**
 * A message that waited is saved when the agent takes it: between two
 * steps, or right after the answer.
 * Nobody answers within a second.
 */
function isQueued(message: MessageRow, answer?: MessageRow): boolean {
  if (!answer) return false

  const answeredAt = answer.completed ?? answer.created
  return answer.finish === 'tool-calls' || message.created - answeredAt < 1000
}

/**
 * Only a person's stop leaves an idle mark that says "interrupted". Copies of old chats have no
 * marks, and there "aborted" was the person.
 */
function isStoppedByPerson(message: MessageRow, later: MessageRow[]): boolean {
  if (message.error !== 'aborted') return false

  const next = later.find(({ type }) => ['idle', 'user', 'assistant'].includes(type))
  if (next?.type === 'idle') return next.outcome === 'interrupted'

  return !message.streamed && message.finish !== 'error'
}

function readAnswer(
  session: Session,
  message: MessageRow,
  { ref, parts, byPerson }: { ref: Ref; parts: PartRow[]; byPerson: boolean },
) {
  recordTokens(session, message, message.streamed !== null)

  recordTools(session, parts, (tool) => ({
    // A fork copies the calls with their ids and times.
    id: `${tool.id}:${tool.start}`,
    name: tool.name,
    line: message.line,
  }))

  if (session.kind !== 'main') return

  addAnswer(
    session,
    {
      ...message,
      ref,
      parts,
      hasError: !!message.error,
      stopped: message.error === 'aborted' ? { byPerson } : undefined,
      startFallback: message.completed ?? message.created,
      endFallback: message.created,
    },
    (tool) => {
      if (!isRefused(tool)) return

      // Closing a question also stops the answer, but it is not a fight.
      return tool.name === 'question' ? 'AskUserQuestion' : (tool.name ?? '')
    },
  )
}

function isRefused({ name, error, message = '' }: PartRow): boolean {
  if (error === 'aborted') {
    const isClosedQuestion =
      name === 'question' && !message.startsWith('Tool execution interrupted')
    return message === 'The user declined this tool call' || isClosedQuestion
  }

  // A rule of the person can also reject a call. Then the message starts with "Permission", and
  // a person's own words follow their no.
  if (error === 'permission.rejected') {
    return !/^(Permission |This non-interactive run )/.test(message)
  }

  return message.startsWith(REFUSED)
}
