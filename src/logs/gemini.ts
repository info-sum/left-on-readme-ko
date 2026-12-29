import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { EventDetails, Moment, Session } from '../shared/types.ts'
import {
  areCounts,
  LogReader,
  newSession,
  optionalString,
  recordCall,
  recordUsage,
  TOOL_NAMES,
} from './log-reader.ts'
import { type Json, readRecords } from './records.ts'

const INTERRUPTED = '[The previous response was interrupted before it completed.]'
const SHELL = 'I ran the following shell command:'

/**
 * Older versions save prompts under a new id after a chat is opened again. Those
 * must be this close to the message.
 */
const MAX_DELAY = 5000

type Line = { line: number; record: Json }
type Log = { details: Json; lines: Line[]; badLines: number }
type Prompt = { at: number; text: string }
type PromptLog = Map<string, Prompt[]>

/** All chats in a project share one prompt log, so we keep it for the whole scan. */
export type PromptLogs = Map<string, Promise<PromptLog>>

export async function readGemini(file: string, logs: PromptLogs = new Map()): Promise<Session> {
  const folder = dirname(dirname(file))
  if (!logs.has(folder)) logs.set(folder, readPromptLog(folder))

  const [log, prompts, project] = await Promise.all([
    readLines(file),
    logs.get(folder)!,
    readFile(join(folder, '.project_root'), 'utf8').then(
      (text) => text.trim(),
      () => undefined,
    ),
  ])

  const reader = new GeminiReader(file, log, prompts)

  reader.session.project = project

  for (const { line, record } of log.lines) reader.add(record, line)

  reader.finish()

  return reader.session
}

class GeminiReader extends LogReader {
  private readonly prompts: PromptLog
  private readonly usedPrompts = new Set<Prompt>()

  /** The record that comes after each one. */
  private readonly next: Map<Json, Json | undefined>
  private typedMessages = 0
  private unmarkedMessages = 0

  constructor(file: string, { details, lines, badLines }: Log, prompts: PromptLog) {
    const kind = details.kind === 'subagent' ? 'subagent' : 'main'

    super(
      file,
      newSession({
        id: details.sessionId ?? '',
        agent: 'gemini',
        surface: 'terminal',
        kind,
        badLines,
      }),
    )

    this.prompts = prompts
    this.next = new Map(lines.map(({ record }, i) => [record, lines[i + 1]?.record]))
    this.skipShellCommands(lines)
  }

  add(record: Json, line: number) {
    const at = Date.parse(record.timestamp)
    if (Number.isNaN(at)) return

    const moment = this.momentOf(at, line)

    if (record.type === 'user') this.readUser(record, moment)
    if (record.type === 'gemini') this.readAnswer(record, moment)
    if (record.type === 'error') this.emit(moment, { type: 'turn_stop', byPerson: false })
    if (isCancelLine(record)) this.emit(moment, { type: 'turn_stop', byPerson: true })
  }

  finish() {
    if (!this.typedMessages && this.unmarkedMessages > 0) {
      this.session.unreadable = 'This log does not mark which messages a person typed.'
    }
  }

  /** The prompt log lists a ! command without the !, so it must not match another message. */
  private skipShellCommands(lines: Line[]) {
    for (const { record } of lines) {
      const text = record.type === 'user' ? firstText(record.content) : ''
      if (!text.startsWith(SHELL)) continue

      const at = Date.parse(record.timestamp)

      for (const prompts of this.prompts.values()) {
        const command = prompts.findLast(
          (p) => p.at <= at && !this.usedPrompts.has(p) && text.includes(`\n${p.text}\n`),
        )

        if (command) this.usedPrompts.add(command)
      }
    }
  }

  private readUser({ content }: Json, moment: Moment) {
    const text = firstText(content)
    const isToolResult = Array.isArray(content) && content.some((part) => part?.functionResponse)
    if (!text || isToolResult || text.startsWith('<session_context>')) return

    // A command after ! goes to the terminal, not to the agent.
    if (text.startsWith(SHELL)) return this.emit(moment, { type: 'auto' })

    const prompt = this.findPrompt(text, moment.at)

    if (prompt) {
      this.usedPrompts.add(prompt)
      this.typedMessages++
      return this.emit(moment, { type: 'human', text: prompt.text, queued: false })
    }

    // The app or a command wrote this, so no time is measured across it.
    this.unmarkedMessages++
    this.emit(moment, { type: 'turn_stop', byPerson: false })
  }

  /**
   * What the person typed for this message. A message with a file
   * (@name) differs from what was typed.
   */
  private findPrompt(text: string, at: number): Prompt | undefined {
    const matching = (prompts: Prompt[] = []) => {
      const last = prompts.findLast((p) => p.at <= at)
      if (!last || this.usedPrompts.has(last) || /^[/!]/.test(last.text)) return
      if (last.text === text || last.text.includes('@')) return last
    }

    const own = matching(this.prompts.get(this.session.id))
    if (own) return own

    for (const [id, prompts] of this.prompts) {
      const other = id === this.session.id ? undefined : matching(prompts)
      if (other && at - other.at < MAX_DELAY) return other
    }
  }

  private readAnswer(record: Json, moment: Moment) {
    const text = textOf(record.content)
    const tools: Json[] = record.toolCalls ?? []

    this.readTokens(record, moment)

    for (const tool of tools) this.readTool(tool, moment.ref.line)

    if (text === INTERRUPTED || (!text.trim() && !tools.length)) return

    this.emit(moment, { type: 'agent' })

    if (!tools.length) return this.emit(moment, { type: 'turn_end', lastText: text })

    this.readCancelledTools(record, tools, moment)
  }

  private readTool(tool: Json, line: number) {
    const server = tool.serverName ?? /\(([^()]+) MCP Server\)$/.exec(tool.displayName ?? '')?.[1]
    recordCall(this.session, { id: tool.id, name: tool.name, line, server })

    const isSkill = tool.name === 'activate_skill' && tool.status === 'success'
    if (isSkill && typeof tool.args?.name === 'string') this.session.skillsUsed.add(tool.args.name)
  }

  private readCancelledTools(record: Json, tools: Json[], moment: Moment) {
    const cancelled = tools.filter((tool) => tool.status === 'cancelled')
    if (!cancelled.length) return

    const refused = cancelled.find((tool) =>
      JSON.stringify(tool.result ?? '').includes('Reason: User denied execution'),
    )

    const at = Date.parse((refused ?? cancelled[0])?.timestamp) || moment.at
    const emit = (event: EventDetails) => this.emit({ ...moment, at }, event)

    if (refused) {
      const tool = TOOL_NAMES[refused.name] ?? String(refused.name)
      emit({ type: 'refused', tool, batch: record.id })
    } else if (!isCancelLine(this.next.get(record))) {
      // Without a cancel line, the person stopped the agent after some of its tools had finished.
      emit({ type: 'turn_stop', byPerson: true })
    }
  }

  private readTokens({ tokens, id, model }: Json, { at, ref }: Moment) {
    if (!tokens) return

    const { input, output, cached, thoughts, total } = tokens

    const base = {
      id: optionalString(id) ?? `line:${ref.line}`,
      at,
      model: typeof model === 'string' ? model : undefined,
    }

    const isValid = areCounts([input, output, cached, thoughts]) && cached <= input

    if (isValid && (total === undefined || total === input + output + thoughts)) {
      if (!(input || output || thoughts)) return

      const counts = { input: input - cached, read: cached, output: output + thoughts }
      recordUsage(this.session, { ...base, ...counts })
    } else if (Number.isSafeInteger(total) && total > 0) {
      recordUsage(this.session, { ...base, input: 0, read: 0, output: 0, unpriced: total })
    }
  }
}

/** Newer versions add one line for each change. Older versions save one JSON document. */
const readLines = (file: string) =>
  file.endsWith('.json') ? readDocument(file) : readChanges(file)

async function readDocument(file: string): Promise<Log> {
  const { messages, ...details } = JSON.parse(await readFile(file, 'utf8')) as Json
  if (!Array.isArray(messages)) throw new Error('This file has no messages.')

  return { details, lines: messages.map((record, i) => ({ line: i + 1, record })), badLines: 0 }
}

async function readChanges(file: string): Promise<Log> {
  const details: Json = {}

  // A message is written again when its tools finish. It keeps its first
  // place and gets its last content.
  const messages = new Map<string, Line>()
  let badLines = 0

  for await (const { line, record } of readRecords(file)) {
    if (!record) badLines++
    else if (record.type && record.id) {
      messages.set(record.id, { line: messages.get(record.id)?.line ?? line, record })
    } else Object.assign(details, record.sessionId ? record : record.$set)
  }

  return { details, lines: [...messages.values()], badLines }
}

async function readPromptLog(folder: string): Promise<PromptLog> {
  try {
    const entries = JSON.parse(await readFile(join(folder, 'logs.json'), 'utf8')) as Json[]

    const typed = entries
      .filter((entry) => entry.type === 'user')
      .map((entry) => ({
        session: String(entry.sessionId),
        at: Date.parse(entry.timestamp),
        text: String(entry.message).trim(),
      }))
      .sort((a, b) => a.at - b.at)

    return Map.groupBy(typed, (prompt) => prompt.session)
  } catch {
    return new Map()
  }
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content
  return Array.isArray(content) ? content.map((part) => part?.text ?? '').join('') : ''
}

const firstText = (content: unknown): string =>
  (Array.isArray(content) ? (content[0]?.text ?? '') : textOf(content)).trim()

const isCancelLine = (record?: Json) =>
  record?.type === 'info' && textOf(record.content) === 'Request cancelled.'
