import { basename } from 'node:path'
import type {
  Call,
  Event,
  EventDetails,
  Kind,
  Moment,
  Session,
  Surface,
  Usage,
} from '../shared/types.ts'
import {
  areCounts,
  LogReader,
  newSession,
  optionalString,
  readLog,
  recordCall,
  recordSkillsIn,
  recordUsage,
} from './log-reader.ts'
import { closed, type Json, NOTHING, type Skim } from './records.ts'

const TOOL_CALLS = new Set([
  'function_call',
  'custom_tool_call',
  'local_shell_call',
  'web_search_call',
  'tool_search_call',
  'mcp_call',
])

const WORK_EVENTS = new Set(['task_started', 'user_message', 'agent_message', 'item_completed'])

/**
 * Chats that Codex or a schedule started. Other names, such as `user` and
 * `tui_side_chat`, are a person.
 */
const NOBODY = /^(codex_exec|subagent|guardian_review|memory_consolidation)$|automation|schedule/

export const readCodex = (file: string): Promise<Session> => readLog(new CodexReader(file), skim)

/**
 * Newer logs record messages as items, and older logs use separate events.
 * Some logs contain both, so we build
 * both lists and take one at the end.
 */
class Timeline {
  readonly events: Event[] = []

  /** True when something already happened in this turn. A message after that was waiting. */
  isActive = false

  add(moment: Moment, event: EventDetails) {
    this.events.push({ ...moment, ...event })
  }

  removeLastTurnStart() {
    this.events.splice(
      this.events.findLastIndex((event) => event.type === 'turn_start'),
      1,
    )
  }
}

class CodexReader extends LogReader {
  private hasDetails = false
  private model: string | undefined
  private speed: string | undefined

  private readonly newer = new Timeline()
  private readonly older = new Timeline()
  private readonly timelines = [this.newer, this.older]
  private isTurnOpen = false
  private turnStart = 0

  /** A command after ! goes to the terminal, not to the agent, but Codex saves it as a turn. */
  private isShellTurn = false

  /** The first part of a fork repeats the first chat. */
  private isCopied = false
  private forkedAt = 0

  /** An exported file can contain several threads, and each one counts its own tokens. */
  private thread = ''
  private readonly totals = new Map<string, Totals>()

  /** False until something happens in the thread. */
  private hasWorked = false

  /** True when the log already had the tokens of the last answer in a record of their own. */
  private isRecorded = false

  private readonly calls = new Map<unknown, Call>()

  constructor(file: string) {
    super(file, newSession({ id: basename(file).replace(/\.jsonl(\.zst)?$/, ''), agent: 'codex' }))
  }

  add(record: Json, line: number) {
    const payload: Json = record.payload ?? {}
    const isDetails = record.type === 'session_meta'

    if (isDetails && !this.hasDetails) this.readDetails(payload)

    const at = Date.parse(record.timestamp)
    if (Number.isNaN(at)) return

    const moment = this.momentOf(at, line)

    if (isDetails) this.readThread(payload, at)
    if (this.isCopied && payload.type === 'task_started') this.isCopied = this.isCopy(payload, at)

    if (record.type === 'token_usage_record') {
      this.readUsage(payload, at)
    } else if (record.type === 'event_msg' && payload.type === 'token_count') {
      this.readTokens(payload, at)
    } else if (!this.isCopied) {
      this.readRecord(record.type, payload, moment)
    }
  }

  finish() {
    const hasNewer = this.newer.events.some((event) => event.type === 'human')
    this.session.events = (hasNewer ? this.newer : this.older).events
    if (!this.hasDetails) this.session.unreadable = 'This log has no session details.'
  }

  private readRecord(type: string, payload: Json, moment: Moment) {
    if (type === 'response_item' || WORK_EVENTS.has(payload.type)) this.hasWorked = true

    if (type === 'turn_context' && typeof payload.model === 'string') this.model = payload.model
    if (type === 'compacted') this.addToBoth(moment, { type: 'compacted', manual: false })
    if (type === 'response_item') this.readResponseItem(payload, moment)
    if (type === 'event_msg') this.readEvent(payload, moment)
  }

  private addToBoth(moment: Moment, event: EventDetails) {
    for (const timeline of this.timelines) timeline.add(moment, event)
  }

  private setActive(isActive: boolean) {
    for (const timeline of this.timelines) timeline.isActive = isActive
  }

  private readDetails(details: Json) {
    this.hasDetails = true
    this.session.id = details.id ?? this.session.id
    this.session.project = details.cwd
    this.session.version = details.cli_version
    this.session.kind = kindOf(details)
    this.session.isHelper = this.session.kind === 'subagent' && !isStarted(details)
    this.session.parent = optionalString(details.source?.subagent?.thread_spawn?.parent_thread_id)
    this.session.surface = surfaceOf(details)
  }

  private readThread(details: Json, at: number) {
    const isThisSession = details.id === this.session.id

    if (details.forked_from_id && !this.session.forkedFrom && isThisSession) {
      this.session.forkedFrom = details.forked_from_id
      this.isCopied = true
      this.forkedAt = at
    }

    if (this.isCopied && !isThisSession) return

    const thread = details.id ?? this.session.id

    if (thread !== this.thread) {
      this.hasWorked = false
      this.model = undefined
    }

    this.thread = thread
    this.model = optionalString(details.model) ?? this.model
  }

  /**
   * Older versions copy the first chat into a fork, with the time of the fork on each line.
   * Only the start time inside a turn stays true.
   */
  private isCopy(turn: Json, at: number) {
    return turn.started_at ? at - turn.started_at * 1000 > 3000 : at - this.forkedAt < 1000
  }

  /**
   * Newer logs have a record for each answer. It also covers the work of a
   * summary, which the totals leave out.
   */
  private readUsage(payload: Json, at: number) {
    const tokens = countsIn(payload.usage ?? {})
    const id = optionalString(payload.response_id)
    if (!tokens || !id || this.isCopied) return

    this.isRecorded = true

    const { input, output, read, writes: unpriced } = tokens
    const model = optionalString(payload.model) ?? this.model

    this.recordAnswer({ id, at, model, input, output, read, unpriced })
  }

  /**
   * Older logs have only totals, so the tokens of one answer are the
   * difference from the total before.
   */
  private readTokens(payload: Json, at: number) {
    const total = tokenTotals(payload)
    if (!total) return

    const before = this.totals.get(this.thread) ?? totalsBefore(payload, total)
    const input = total.input - (before?.input ?? 0)
    const output = total.output - (before?.output ?? 0)
    const read = total.read - (before?.read ?? 0)
    const unpriced = total.writes - (before?.writes ?? 0)
    const isLower = input < 0 || output < 0 || read < 0 || unpriced < 0
    if (isLower || !(input || output || read || unpriced)) return

    this.totals.set(this.thread, total)

    const { isRecorded } = this

    this.isRecorded = false

    // The history of a fork, and a total before the first turn, only say where the count starts.
    if (isRecorded || this.isCopied || !this.hasWorked) return

    const id = [this.thread, total.input, total.output, total.read, total.writes].join(':')
    this.recordAnswer({ id, at, model: this.model, input, output, read, unpriced })
  }

  private recordAnswer(usage: Usage) {
    recordUsage(this.session, this.speed ? { ...usage, speed: this.speed } : usage)
  }

  private readToolCall(item: Json, line: number) {
    const id = item.call_id ?? item.id
    const known = this.calls.get(id)

    if (known) {
      if (typeof item.server === 'string' && item.server.trim()) known.server = item.server.trim()
      return
    }

    const server =
      item.server ??
      item.server_name ??
      item.server_label ??
      /^mcp__(.+?)(?:__)?$/.exec(item.namespace)?.[1]

    const call = recordCall(this.session, { id, name: item.name ?? item.tool, line, server })

    if (id) this.calls.set(id, call)
  }

  private readResponseItem(item: Json, moment: Moment) {
    if (TOOL_CALLS.has(item.type)) {
      this.readToolCall(item, moment.ref.line)
      recordSkillsIn(this.session, item.arguments ?? item.input)
      this.addToBoth(moment, { type: 'agent' })
      this.setActive(true)
    }

    if (item.type === 'message' && item.role === 'user') this.readAppText(textOf(item.content))
  }

  /**
   * Text that the app adds for the agent: a skill, a command of the
   * person, or the rules of the project.
   */
  private readAppText(text: string) {
    const skill = text.match(
      /^<skill>\s*<name>([\w.-]+)<\/name>\s*<path>[^<]+\/SKILL\.md<\/path>/,
    )?.[1]

    if (skill) this.session.skillsUsed.add(skill)

    const isQuiet = this.timelines.every((timeline) => !timeline.isActive)

    if (text.startsWith('<user_shell_command>') && this.isTurnOpen && isQuiet) {
      for (const timeline of this.timelines) timeline.removeLastTurnStart()
      this.isTurnOpen = false
      this.isShellTurn = true
    }

    const rules = text.match(
      /^# AGENTS\.md instructions[\s\S]*?<INSTRUCTIONS>([\s\S]*?)<\/INSTRUCTIONS>/,
    )?.[1]

    if (rules !== undefined) {
      const size = rules.trim().length
      this.session.instructionChars = Math.max(this.session.instructionChars ?? 0, size)
    }
  }

  private readEvent(payload: Json, moment: Moment) {
    switch (payload.type) {
      case 'thread_settings_applied':
        this.speed = optionalString(payload.thread_settings?.service_tier)
        return
      case 'item_completed':
        return this.readItem(payload.item ?? {}, moment)
      case 'user_message':
        return this.readTyped(this.older, payload.message ?? '', moment)
      case 'agent_message':
        return this.readAnswer(this.older, payload.message, moment)
      case 'task_started':
        return this.startTurn(moment)
      case 'task_complete':
      case 'turn_aborted':
        return this.endTurn(payload, moment)
    }
  }

  private readItem(item: Json, moment: Moment) {
    if (item.type === 'McpToolCall') this.readToolCall(item, moment.ref.line)
    if (item.type === 'UserMessage') this.readTyped(this.newer, textOf(item.content), moment)
    if (item.type === 'AgentMessage') this.readAnswer(this.newer, textOf(item.content), moment)
    if (item.type === 'CommandExecution') recordSkillsIn(this.session, item.command)
  }

  private readTyped(timeline: Timeline, raw: string, moment: Moment) {
    const queued = this.isTurnOpen && timeline.isActive

    // Codex can write the first message of a turn long after the person sent it.
    const at = this.isTurnOpen && !queued ? this.turnStart : moment.at

    timeline.add({ ...moment, at }, { type: 'human', text: typedText(raw), queued })
    timeline.isActive = true
  }

  private readAnswer(timeline: Timeline, text: string | undefined, moment: Moment) {
    if (!text?.trim()) return

    timeline.add(moment, { type: 'agent' })
    timeline.isActive = true
  }

  private startTurn(moment: Moment) {
    this.isShellTurn = false

    // The previous turn never finished, for example because the app closed.
    if (this.isTurnOpen) this.addToBoth(moment, { type: 'turn_stop', byPerson: false })

    this.addToBoth(moment, { type: 'turn_start' })
    this.isTurnOpen = true
    this.turnStart = moment.at
    this.setActive(false)
  }

  private endTurn(payload: Json, moment: Moment) {
    if (this.isShellTurn) {
      this.isShellTurn = false
      return
    }

    this.isTurnOpen = false

    if (payload.type === 'turn_aborted') {
      this.addToBoth(moment, { type: 'turn_stop', byPerson: payload.reason === 'interrupted' })
    } else if (payload.error) {
      this.addToBoth(moment, { type: 'turn_stop', byPerson: false })
    } else {
      this.addToBoth(moment, {
        type: 'turn_end',
        lastText: optionalString(payload.last_agent_message) ?? '',
      })
    }
  }
}

function kindOf({ source, thread_source = '' }: Json): Kind {
  if (source && typeof source === 'object') return 'subagent'
  return source === 'exec' || NOBODY.test(thread_source ?? '') ? 'automatic' : 'main'
}

/**
 * Codex also saves threads of its own as subagents, for example the one that checks permissions.
 */
const isStarted = ({ source }: Json) =>
  !!source.subagent?.thread_spawn || source.subagent === 'review'

function surfaceOf({ source, originator }: Json): Surface {
  if (/desktop/i.test(originator ?? '')) return 'desktop'
  return source === 'cli' || /tui|cli/i.test(originator ?? '') ? 'terminal' : 'unknown'
}

const textOf = (content: unknown) =>
  Array.isArray(content) ? content.map((block) => block?.text ?? '').join('\n') : ''

/** The apps add file lists before the person's text, under a "My request" heading. */
function typedText(raw: string): string {
  const parts = raw.split(/^## My request(?: for Codex)?:[ \t]*$/m)

  return parts
    .at(-1)!
    .replace(/<environment_context>[\s\S]*?<\/environment_context>/g, '')
    .replace(
      /<send_user_message_question_reply>([\s\S]*?)<\/send_user_message_question_reply>/g,
      (_, replies) => answersIn(replies),
    )
    .trim()
}

/**
 * A reply to an agent's question form also contains the agent's question. Keep only the answers.
 */
function answersIn(replies: string): string {
  try {
    return JSON.parse(replies)
      .map((reply: Json) => reply.answer ?? '')
      .join('\n')
  } catch {
    return ''
  }
}

type Totals = { input: number; output: number; read: number; writes: number }

const tokenTotals = (payload: Json) => countsIn(payload.info?.total_token_usage ?? payload)

function countsIn(usage: Json): Totals | undefined {
  const { input_tokens: input, output_tokens: output } = usage
  const { cached_input_tokens: read = 0, cache_write_input_tokens: writes = 0 } = usage
  if (!areCounts([input, output, read, writes])) return

  // Input includes cached tokens unless the reported total accounts for writes separately.
  const hasSeparateWrites = usage.total_tokens === input + output + writes
  const fresh = input - read - (hasSeparateWrites ? 0 : writes)
  if (fresh >= 0) return { input: fresh, output, read, writes }
}

/**
 * A thread can continue the totals of the thread that started it. The first
 * answer says where its own tokens start.
 */
function totalsBefore({ info }: Json, total: Totals): Totals | undefined {
  const first = tokenTotals({ info: { total_token_usage: info?.last_token_usage } })
  if (!first) return

  const before = {
    input: total.input - first.input,
    output: total.output - first.output,
    read: total.read - first.read,
    writes: total.writes - first.writes,
  }

  return areCounts(Object.values(before)) ? before : undefined
}

const START =
  /^\{"timestamp":"([^"\\]+)",(?:"ordinal":\d+,)?"type":"(\w+)","payload":\{(?:"type":"(\w+)",)?/

const TYPES = new Set([
  'session_meta',
  'turn_context',
  'response_item',
  'event_msg',
  'compacted',
  'token_usage_record',
])

const EVENTS = new Set([
  'token_count',
  'item_completed',
  'thread_settings_applied',
  'user_message',
  'agent_message',
  'task_started',
  'task_complete',
  'turn_aborted',
])

const MCP_CALL = /"item":(\{"type":"McpToolCall",(?:"\w+":"[^"\\]*",)*)"arguments":/

const MESSAGE =
  /"type":"message",(?:"id":"[^"\\]*",)?"role":"(\w+)"(?:,"content":\[\{"type":"input_text","text":"(.{20}))?/

/**
 * The starts of user messages that the app writes itself and that we read. An escaped
 * first letter could hide one of them.
 */
const APP_TEXT = /^(\\u|<skill>|<user_shell_com|# AGENTS)/

/**
 * The types come first on the line, and most of them never matter: tool output,
 * reasoning, and copies of the chat.
 */
const skim: Skim = (head, bytes) => {
  const [, timestamp, type, inner] = START.exec(head) ?? []
  if (!type) return
  if (type === 'compacted') return { timestamp, type }
  if (!TYPES.has(type)) return NOTHING
  if (!inner) return
  if (type === 'event_msg') return skimEvent(head, bytes, { timestamp, type, inner })
  if (type === 'response_item' && !TOOL_CALLS.has(inner)) return skimMessage(head, inner)
}

function skimEvent(head: string, bytes: Buffer | undefined, { timestamp, type, inner }: Json) {
  if (!EVENTS.has(inner)) return NOTHING
  if (inner !== 'item_completed') return

  const call = MCP_CALL.exec(head)?.[1]
  const item = call ? closed(call) : undefined
  if (item?.id && item.server && item.tool) {
    return { timestamp, type, payload: { type: inner, item } }
  }

  // A command matters only when it opens a skill.
  const isCommand = head.includes('"item":{"type":"CommandExecution"')
  if (bytes && isCommand && !bytes.includes('SKILL.md')) return NOTHING
}

function skimMessage(head: string, inner: string) {
  if (inner !== 'message') return NOTHING

  const [, role, text] = MESSAGE.exec(head) ?? []
  if (role && (role !== 'user' || (text && !APP_TEXT.test(text)))) return NOTHING
}
