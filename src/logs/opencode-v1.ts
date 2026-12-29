import type { DatabaseSync } from 'node:sqlite'
import type { Session } from '../shared/types.ts'
import { newSession } from './log-reader.ts'
import { addAnswer, type Part, REFUSED, recordTokens, recordTools } from './opencode-answer.ts'

type SessionRow = {
  id: string
  parent_id?: string
  directory: string
  version: string
  permission?: string
}

type MessageRow = {
  line: number
  id: string
  role: string
  created: number
  completed?: number
  finish?: string
  error?: string
  summary?: number
  parent?: string
  model?: string
  tokens?: string
}

type PartRow = Part & {
  id: string
  server?: string
  synthetic?: number
  auto?: number
  tool?: string
  error?: string
}

const SESSIONS = 'select id, parent_id, directory, version, permission from session order by id'

const MESSAGES = `
  select
    rowid as line,
    id,
    json_extract(data, '$.role') as role,
    json_extract(data, '$.time.created') as created,
    json_extract(data, '$.time.completed') as completed,
    json_extract(data, '$.finish') as finish,
    json_extract(data, '$.error.name') as error,
    json_extract(data, '$.modelID') as model,
    case when json_type(data, '$.tokens') = 'object' then json_extract(data, '$.tokens') end as tokens,
    json_type(data, '$.summary') = 'true' as summary,
    json_extract(data, '$.parentID') as parent
  from message
  where session_id = ?
  order by rowid`

const PARTS = `
  select
    id,
    json_extract(data, '$.type') as type,
    json_extract(data, '$.text') as text,
    json_extract(data, '$.synthetic') as synthetic,
    json_extract(data, '$.auto') as auto,
    json_extract(data, '$.tool') as tool,
    json_extract(data, '$.state.input.name') as skill,
    json_extract(data, '$.state.metadata.mcpServerName') as server,
    json_extract(data, '$.state.status') as status,
    json_extract(data, '$.state.error') as error,
    coalesce(json_extract(data, '$.time.start'), json_extract(data, '$.state.time.start')) as start,
    coalesce(json_extract(data, '$.time.end'), json_extract(data, '$.state.time.end')) as end
  from part
  where message_id = ?
  order by id`

/** The tables of OpenCode 1. */
export function readFirstVersion(db: DatabaseSync, file: string): Session[] {
  const messagesOf = db.prepare(MESSAGES)
  const partsOf = db.prepare(PARTS)

  return (db.prepare(SESSIONS).all() as SessionRow[]).map((row) => {
    const session = newSession({
      id: row.id,
      agent: 'opencode',
      project: row.directory,
      version: row.version,
      kind: kindOf(row),
      parent: row.parent_id ?? undefined,
    })

    const messages = messagesOf.all(row.id) as MessageRow[]

    const chat = new Chat(
      session,
      `${file}#${row.id}`,
      messages,
      (id) => partsOf.all(id) as PartRow[],
    )

    chat.read()

    return session
  })
}

function kindOf(row: SessionRow) {
  if (row.parent_id) return 'subagent'
  return isScript(row.permission) ? 'automatic' : 'main'
}

/** `opencode run` forbids the question form, because no person is there to answer. */
function isScript(permission?: string): boolean {
  if (!permission) return false

  const rules = JSON.parse(permission)

  return (
    Array.isArray(rules) &&
    rules.some((rule) => rule?.permission === 'question' && rule.action === 'deny')
  )
}

class Chat {
  private readonly session: Session
  private readonly file: string
  private readonly messages: MessageRow[]
  private readonly partsOf: (id: string) => PartRow[]
  private readonly prompts: Map<string, PartRow[]>
  private readonly answers: MessageRow[]
  private readonly summarized: Set<string | undefined>

  constructor(
    session: Session,
    file: string,
    messages: MessageRow[],
    partsOf: (id: string) => PartRow[],
  ) {
    this.session = session
    this.file = file
    this.messages = messages
    this.partsOf = partsOf

    this.prompts = new Map(
      messages.filter((m) => m.role === 'user').map((m) => [m.id, partsOf(m.id)]),
    )

    // A command after ! goes to the terminal, not to the agent, but
    // OpenCode saves an answer for it.
    const isShell = (id?: string) => !!id && this.prompts.get(id)?.some(isShellCommand)
    this.answers = messages.filter((m) => m.role === 'assistant' && !isShell(m.parent))

    this.summarized = new Set(
      this.answers.filter((a) => a.summary && a.completed && !a.error).map((a) => a.parent),
    )
  }

  read() {
    const answers = new Set(this.answers)

    for (const message of this.messages) {
      if (message.role === 'user' && this.session.kind === 'main') this.readPrompt(message)
      if (answers.has(message)) this.readAnswer(message)
    }

    this.session.events.sort((a, b) => a.at - b.at)
  }

  private readPrompt(message: MessageRow) {
    const { events } = this.session
    const parts = this.prompts.get(message.id)!
    const moment = { at: message.created, ref: { file: this.file, line: message.line } }
    const compaction = parts.find((part) => part.type === 'compaction')

    if (compaction) {
      if (this.summarized.has(message.id)) {
        events.push({ ...moment, type: 'compacted', manual: !compaction.auto })
      }

      return
    }

    const text = parts
      .filter((part) => part.type === 'text' && !part.synthetic)
      .map((part) => part.text ?? '')
      .join('\n')
      .trim()

    if (text) events.push({ ...moment, type: 'human', text, queued: this.isQueued(message) })
    else events.push({ ...moment, type: 'auto' })
  }

  /** True when the agent was still working on another message. */
  private isQueued({ id, created }: MessageRow) {
    return this.answers.some(
      (a) => a.parent !== id && a.created <= created && !!a.completed && created < a.completed,
    )
  }

  private readAnswer(message: MessageRow) {
    recordTokens(this.session, message)

    const parts = this.partsOf(message.id)

    recordTools(this.session, parts, (tool) => ({
      // The part id stays unique even when the provider's callID was redacted.
      id: tool.id,
      name: tool.tool,
      line: message.line,
      server: tool.server,
    }))

    if (this.session.kind !== 'main' || message.summary) return

    const lastPart = Math.max(message.created, ...parts.map((p) => p.end ?? p.start ?? 0))

    addAnswer(
      this.session,
      {
        ...message,
        ref: { file: this.file, line: message.line },
        parts,
        hasError: !!message.error,
        stopped: message.error === 'MessageAbortedError' ? { byPerson: true } : undefined,
        startFallback: message.created,
        endFallback: lastPart,
      },
      (tool) => (tool.error?.startsWith(REFUSED) ? (tool.tool ?? '') : undefined),
    )
  }
}

const isShellCommand = (part: PartRow) =>
  !!part.synthetic && !!part.text?.startsWith('The following tool was executed by the user')
