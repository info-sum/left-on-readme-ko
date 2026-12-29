import { basename } from 'node:path'
import { sum } from '../shared/collections.ts'
import type { Moment, Session, Surface, Usage } from '../shared/types.ts'
import {
  areCounts,
  LogReader,
  newSession,
  optionalString,
  readLog,
  recordCall,
  recordSkillsIn,
  recordUsage,
  serverIn,
} from './log-reader.ts'
import { closed, type Json, type Skim } from './records.ts'

/** Subagents have their logs in a folder that has the id of the chat. */
const SUBAGENT_OF = /([^/\\]+)[/\\]subagents[/\\]/

const SURFACES: Record<string, Surface> = { cli: 'terminal', 'claude-desktop': 'desktop' }

/** Claude Code writes this sentence into the result of a tool that the person refused. */
const REFUSED = "The user doesn't want to proceed with this tool use"

/** Esc while a tool runs writes the same sentence. Only newer versions add a correction to it. */
const WAS_RUNNING = 'this call was stopped while running'

export const readClaude = (file: string): Promise<Session> => readLog(new ClaudeReader(file), skim)

class ClaudeReader extends LogReader {
  /** True when this version of the log marks what a person typed. */
  private marksPeople = false
  private unmarkedMessages = 0

  /** One answer can be several records with the same message id. */
  private answer = { id: '', text: '' }
  private readonly tools = new Map<string, { tool: string; batch: string }>()

  /** In this mode the app does not ask for permission, so there is nothing to refuse. */
  private skipsPermissions = false
  private readonly responses = new Map<string, Usage[]>()

  constructor(file: string) {
    const id = basename(file, '.jsonl')
    const isSubagent = id.startsWith('agent-') || file.includes('/subagents/')

    super(file, newSession({ id, agent: 'claude', kind: isSubagent ? 'subagent' : 'main' }))
    this.session.parent = SUBAGENT_OF.exec(file)?.[1]
  }

  add(record: Json, line: number) {
    this.readDetails(record)

    const at = Date.parse(record.timestamp)
    if (Number.isNaN(at)) return

    const moment = this.momentOf(at, line)

    if (record.type === 'attachment') this.readAttachment(record.attachment ?? {}, moment)

    const isInlineSubagent =
      (record.isSidechain || record.parent_tool_use_id) && this.session.kind !== 'subagent'
    if (isInlineSubagent) return

    if (record.type === 'system' && record.subtype === 'compact_boundary') {
      this.emit(moment, {
        type: 'compacted',
        manual: record.compactMetadata?.trigger === 'manual',
      })
    }

    if (record.type === 'user') this.readUser(record, moment)
    if (record.type === 'assistant') this.readAssistant(record, moment)
  }

  finish() {
    for (const usage of [...this.responses.values()].flat()) recordUsage(this.session, usage)

    if (!this.marksPeople && this.unmarkedMessages > 0 && this.session.kind === 'main') {
      this.session.unreadable = 'This older log does not mark which messages a person typed.'
    }
  }

  private readDetails({ sessionId, cwd, version, entrypoint, permissionMode }: Json) {
    const { session } = this

    if (permissionMode) this.skipsPermissions = permissionMode === 'bypassPermissions'
    if (sessionId && session.kind !== 'subagent') session.id = sessionId
    if (cwd) session.project ??= cwd
    if (version) session.version = version

    if (!entrypoint) return

    session.surface = SURFACES[entrypoint] ?? 'unknown'

    if (session.kind === 'main' && String(entrypoint).startsWith('sdk')) session.kind = 'automatic'
  }

  private readAttachment(attachment: Json, moment: Moment) {
    if (attachment.type === 'instructions' && Array.isArray(attachment.files)) {
      const size = sum(attachment.files.map((file: Json) => file?.content?.length ?? 0))
      this.session.instructionChars = Math.max(this.session.instructionChars ?? 0, size)
    }

    if (attachment.type === 'deferred_tools_delta') this.readServers(attachment.addedNames)

    if (attachment.type !== 'queued_command') return
    if (attachment.origin?.kind !== 'human') return this.emit(moment, { type: 'auto' })

    this.marksPeople = true
    this.emit(moment, { type: 'human', text: typedText(textOf(attachment.prompt)), queued: true })
  }

  private readServers(tools: unknown) {
    for (const tool of Array.isArray(tools) ? tools : []) {
      const server = serverIn(tool)
      if (!server) continue

      this.session.servers ??= new Set()
      this.session.servers.add(server)
    }
  }

  private readUser(record: Json, moment: Moment) {
    const content = record.message?.content
    const raw = textOf(content)

    this.readCommandsAndSkills(raw, record.isMeta)

    const results: Json[] = Array.isArray(content)
      ? content.filter((block) => block?.type === 'tool_result')
      : []

    for (const result of results) this.readToolResult(result, record, moment)

    if (raw.startsWith('[Request interrupted') || record.interruptedMessageId) {
      this.emit(moment, { type: 'turn_stop', byPerson: true })
    } else if (record.origin?.kind === 'human') {
      this.marksPeople = true
      this.readTyped(raw, record.promptSource === 'queued', moment)
    } else if (record.origin?.kind || raw.startsWith('<teammate-message')) {
      this.emit(moment, { type: 'auto' })
    } else if (!results.length && !record.isMeta && !record.isCompactSummary && isFreeText(raw)) {
      // In a subagent or an automatic session, this is the task from a
      // program, and the work starts here.
      if (this.session.kind !== 'main') return this.emit(moment, { type: 'auto' })

      // We cannot know who wrote this, so no time is measured across it.
      this.unmarkedMessages++
      this.emit(moment, { type: 'turn_stop', byPerson: false })
    }
  }

  private readTyped(raw: string, queued: boolean, moment: Moment) {
    // A command after ! goes to the terminal, not to the agent.
    if (raw.startsWith('<bash-input>')) this.emit(moment, { type: 'auto' })
    else this.emit(moment, { type: 'human', text: typedText(raw), queued })
  }

  private readCommandsAndSkills(raw: string, isMeta: boolean) {
    const command = raw.match(/^<command-name>\/?([\w:.-]+)<\/command-name>/)?.[1]

    if (command) {
      this.session.commands ??= new Set()
      this.session.commands.add(command)
    }

    const skill =
      isMeta && raw.match(/^Base directory for this skill: .*\/skills\/([\w.-]+)\s*(?:\n|$)/)?.[1]

    if (skill) this.session.skillsUsed.add(skill)
  }

  private readToolResult(result: Json, { toolDenialBeforeRun }: Json, moment: Moment) {
    const text = textOf(result.content)
    if (!result.is_error || !text.startsWith(REFUSED)) return

    const unknown = { tool: '', batch: `${this.file}:${moment.ref.line}` }
    const call = this.tools.get(result.tool_use_id) ?? unknown
    const wasRunning =
      text.includes(WAS_RUNNING) || (this.skipsPermissions && toolDenialBeforeRun !== true)

    this.emit(moment, { type: 'refused', ...call, wasRunning })
  }

  private readAssistant(record: Json, moment: Moment) {
    if (record.isApiErrorMessage) return this.emit(moment, { type: 'turn_stop', byPerson: false })

    const message: Json = record.message ?? {}
    const { line } = moment.ref

    // Each content block can repeat or revise the same response's token counts.
    const usage = responseUsage(message, moment.at, line)

    if (usage) this.responses.set(message.id || `line:${line}`, usage)

    if (!Array.isArray(message.content)) return

    if (message.id !== this.answer.id) this.answer = { id: message.id, text: '' }

    this.answer.text += textOf(message.content)

    for (const block of message.content) this.readBlock(block, message.id, moment)

    if (message.stop_reason === 'end_turn') {
      this.emit(moment, { type: 'turn_end', lastText: this.answer.text })
    }
  }

  private readBlock(block: Json | undefined, messageId: unknown, moment: Moment) {
    if (!block) return

    if (['tool_use', 'server_tool_use', 'mcp_tool_use'].includes(block.type)) {
      if (!block.id || !this.tools.has(block.id)) {
        const server = block.server_name ?? block.server
        recordCall(this.session, { id: block.id, name: block.name, line: moment.ref.line, server })
      }

      this.tools.set(block.id, { tool: String(block.name), batch: String(messageId) })
    }

    if (block.type === 'tool_use') {
      if (block.name === 'Skill' && block.input?.skill) {
        this.session.skillsUsed.add(String(block.input.skill))
      }

      recordSkillsIn(this.session, block.input)
      this.emit(moment, { type: 'agent' })
    }

    if (block.type === 'text' && block.text?.trim()) this.emit(moment, { type: 'agent' })
  }
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''

  return content
    .filter((block) => block?.type === 'text')
    .map((block) => block.text ?? '')
    .join('\n')
}

/** Keeps what the person typed: a command becomes `/name`, pasted blocks are removed. */
function typedText(raw: string): string {
  const command = raw.match(/<command-name>\/?([\w:.-]+)<\/command-name>/)
  if (command) return `/${command[1]}`

  return raw.replace(/<(pasted_content|system-reminder)\b[\s\S]*?<\/\1[^>]*>/g, '').trim()
}

/** Text without the tags and headings that the app itself writes. */
const isFreeText = (raw: string) =>
  raw.trim() !== '' && !/^\s*(<|This session is being continued|Caveat:)/.test(raw)

const TOKEN_COUNTERS = [
  'input_tokens',
  'output_tokens',
  'cache_read_input_tokens',
  'cache_creation_input_tokens',
]

/**
 * Cache writes for 5 and for 60 minutes. Some logs have them only in
 * the separate steps of an answer.
 */
function cacheWrites(usage: Json) {
  const inUsage = {
    write5: usage.cache_creation?.ephemeral_5m_input_tokens ?? 0,
    write60: usage.cache_creation?.ephemeral_1h_input_tokens ?? 0,
  }

  const total = usage.cache_creation_input_tokens ?? inUsage.write5 + inUsage.write60
  if (total <= inUsage.write5 + inUsage.write60 || !Array.isArray(usage.iterations)) {
    return { ...inUsage, total }
  }

  const inSteps = (key: string) =>
    sum(usage.iterations.map((step: Json) => step?.cache_creation?.[key] ?? 0))
  const write5 = inSteps('ephemeral_5m_input_tokens')
  const write60 = inSteps('ephemeral_1h_input_tokens')
  const isComplete = areCounts([write5, write60]) && write5 + write60 === total

  return isComplete ? { write5, write60, total } : { ...inUsage, total }
}

function tokenCounts(
  usage: Json,
  { id, model, at }: { id: string; model?: string; at: number },
): Usage | undefined {
  const { input_tokens: input, output_tokens: output, cache_read_input_tokens: read = 0 } = usage
  const { write5, write60, total } = cacheWrites(usage)
  if (!areCounts([input, output, read, write5, write60, total])) return
  if (!(input || output || read || total)) return

  const base = { id, at, model, input, output, read }
  const unpriced = total - write5 - write60

  return unpriced < 0 ? { ...base, unpriced: total } : { ...base, write5, write60, unpriced }
}

/** What else can change the price of an answer. */
const conditionsOf = ({ speed, inference_geo }: Json): Partial<Usage> => ({
  ...(speed === 'fast' && { speed }),
  ...(inference_geo === 'us' && { isUsOnly: true }),
})

/** The tokens of one answer, or undefined while it is not complete. */
function responseUsage(message: Json, at: number, line: number): Usage[] | undefined {
  const conditions = conditionsOf(message.usage ?? {})
  return partsOf(message, at, line)?.map((part) => ({ ...part, ...conditions }))
}

/** A second model can help with an answer, and it has its own price. */
function partsOf(message: Json, at: number, line: number): Usage[] | undefined {
  const { usage } = message
  if (!usage || message.stop_reason === null) return

  const id = optionalString(message.id) ?? `line:${line}`
  const model = typeof message.model === 'string' ? message.model : undefined
  const whole = tokenCounts(usage, { id, model, at })
  if (!whole) return
  if (!model || !Array.isArray(usage.iterations)) return [whole]

  const steps: Json[] = usage.iterations
  const usesOtherModel = (step: Json) => !!optionalString(step?.model) && step.model !== model
  if (!steps.some(usesOtherModel)) return [whole]

  // Some logs exclude a second model from the whole. Check all four counters before adding it.
  const addUpToWhole = (part: Json[]) =>
    TOKEN_COUNTERS.every((key) => sum(part.map((step) => step?.[key] ?? 0)) === (usage[key] ?? 0))
  const isSeparate = addUpToWhole(steps.filter((step) => !usesOtherModel(step)))
  if (!isSeparate && !addUpToWhole(steps)) return [whole]

  const parts = steps.flatMap((step, i) => {
    if (isSeparate && !usesOtherModel(step)) return []

    const stepModel = usesOtherModel(step) ? step.model : model
    return [tokenCounts(step ?? {}, { id: `${id}:iteration:${i}`, model: stepModel, at })]
  })

  const known = parts.filter((part) => part !== undefined)
  if (known.length < parts.length) return [whole]

  return isSeparate ? [whole, ...known] : known
}

/**
 * Copies of requests to the model. Only the plain fields before the copy
 * say something about the session.
 */
const COPY =
  /^(\{"type":"(?:api-request(?:-blob|-shape)?|data-flow-records)",(?:"\w+":(?:"[^"\\]*"|\w+),)*)"\w+":[[{]/

const ATTACHMENT = /^\{(?:"\w+":(?:"[^"\\]*"|\w+),)*"attachment":\{"type":"(\w+)"/

const RESULT =
  /^\{(?:"\w+":(?:"[^"\\]*"|\w+),)*"type":"user","message":\{"role":"user","content":\[\{(?:"tool_use_id":"[^"\\]*",)?"type":"tool_result"/

/**
 * With one of these, a tool result can also be a message, a stop, or a refusal. The
 * origin of a message starts with its kind.
 */
const MORE_THAN_RESULT = ['"origin":{"kind":', '"interruptedMessageId":', REFUSED]

const ATTACHMENTS = new Set(['instructions', 'queued_command', 'deferred_tools_delta'])

/**
 * Tool results and most attachments matter only for the session details that come last on the line.
 */
const skim: Skim = (head, bytes) => {
  const copy = COPY.exec(head)
  if (copy) return closed(copy[1]!)
  if (!bytes) return

  const attachment = ATTACHMENT.exec(head)?.[1]
  const isSkippable = attachment ? !ATTACHMENTS.has(attachment) : isPlainResult(head, bytes)
  if (isSkippable) return sessionDetails(bytes)
}

function isPlainResult(head: string, bytes: Buffer): boolean {
  if (!RESULT.test(head) || MORE_THAN_RESULT.some((mark) => bytes.includes(mark))) return false

  // The text of the person can stand next to a result, in the same message. The
  // copy in toolUseResult does not matter.
  const end = bytes.indexOf('},"uuid":"')
  return end !== -1 && !bytes.subarray(0, end).includes('"type":"text"')
}

/**
 * If the end of a line is a complete object after we add a brace, then its keys are
 * the last keys of the record itself.
 */
function sessionDetails(bytes: Buffer): Json | undefined {
  const start = bytes.lastIndexOf(',"entrypoint":')
  if (start === -1) return

  try {
    const json = `{${bytes.toString('utf8', start + 1)}`
    const { entrypoint, cwd, sessionId, version } = JSON.parse(json)
    if (entrypoint && cwd && sessionId && version) return { entrypoint, cwd, sessionId, version }
  } catch {}
}
