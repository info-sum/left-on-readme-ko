import { basename, dirname } from 'node:path'
import type { HumanEvent, Moment, Session } from '../shared/types.ts'
import {
  areCounts,
  LogReader,
  newSession,
  readLog,
  recordCall,
  recordUsage,
  TOOL_NAMES,
} from './log-reader.ts'
import { type Json, NOTHING, type Skim } from './records.ts'

const REFUSED = 'The user rejected this tool call'

/** The result of a tool matters only when it is a refusal. */
const skim: Skim = (head, bytes) => {
  const isResult = head.startsWith('{"type":"tool.execution_complete",')
  if (isResult && bytes && !bytes.includes(REFUSED)) return NOTHING
}

export const readCopilot = (file: string): Promise<Session> =>
  readLog(new CopilotReader(file), skim)

type Tool = { name: string; batch: string; line: number; server?: string }

class CopilotReader extends LogReader {
  private readonly tools = new Map<string, Tool>()
  private readonly shutdowns = new Map<number, { at: number; models: Record<string, Json> }>()

  /**
   * Older versions do not mark typed messages, so these wait for proof. One run of a script sends
   * one message, so more messages prove a person.
   */
  private unproven: HumanEvent[] = []
  private unknownMessages = 0
  private scriptMessages = 0

  constructor(file: string) {
    super(file, newSession({ id: basename(dirname(file)), agent: 'copilot', surface: 'terminal' }))
  }

  add(record: Json, line: number) {
    const at = Date.parse(record.timestamp)
    const data: Json = record.data ?? {}
    const isSubagent = record.agentId || data.parentToolCallId
    if (Number.isNaN(at) || isSubagent) return

    this.readRecord(record.type, data, this.momentOf(at, line))
  }

  finish() {
    this.endRun(false)

    for (const [id, { name, line, server }] of this.tools) {
      recordCall(this.session, { id, name, line, server })
    }

    this.readTokens()

    if (this.session.events.some((event) => event.type === 'human')) return

    if (this.unknownMessages) {
      this.session.unreadable = 'This older log does not mark which messages a person typed.'
    } else if (this.scriptMessages) this.session.kind = 'automatic'
  }

  private readRecord(type: string, data: Json, moment: Moment) {
    switch (type) {
      case 'session.start':
        this.session.id = data.sessionId ?? this.session.id
        this.session.version = data.copilotVersion
        return this.startRun(data)
      case 'session.resume':
        return this.startRun(data)
      case 'session.shutdown':
        if (data.modelMetrics) {
          const start = data.sessionStartTime ?? moment.at
          this.shutdowns.set(start, { at: moment.at, models: data.modelMetrics })
        }

        return
      case 'session.compaction_complete':
        if (!data.success) return
        return this.emit(moment, { type: 'compacted', manual: data.trigger === 'manual' })
      case 'session.error':
        return this.emit(moment, { type: 'turn_stop', byPerson: false })
      case 'system.notification':
        return this.emit(moment, { type: 'auto' })
      case 'skill.invoked':
        if (typeof data.name === 'string') this.session.skillsUsed.add(data.name)
        return
      case 'user.message':
        return this.readUser(data, moment)
      case 'assistant.message':
        return this.readAssistant(data, moment)
      case 'tool.execution_start':
        return this.readToolStart(data)
      case 'tool.execution_complete':
        return this.readToolResult(data, moment)
      case 'abort':
        return this.readAbort(data, moment)
    }
  }

  private startRun(data: Json) {
    this.endRun(false)
    this.session.project ??= data.context?.cwd
  }

  /** Decides if the messages of a run came from a person. */
  private endRun(isPerson: boolean) {
    if (!isPerson && this.unproven.length < 2) {
      const { events } = this.session

      for (const message of this.unproven) {
        this.unknownMessages++
        const { at, ref } = message
        events[events.indexOf(message)] = { at, ref, type: 'turn_stop', byPerson: false }
      }
    }

    this.unproven = []
  }

  private readUser(data: Json, moment: Moment) {
    const text = String(data.content ?? '').trim()
    if (!text || data.source) return this.emit(moment, { type: 'auto' })

    const isQueued = data.delivery === 'queued'

    if (data.delivery && !data.clientTurnId && !isQueued) {
      this.scriptMessages++
      return this.emit(moment, { type: 'auto' })
    }

    const message: HumanEvent = { ...moment, type: 'human', text, queued: isQueued }

    if (!data.delivery) this.unproven.push(message)

    this.session.events.push(message)
  }

  private readAssistant(data: Json, moment: Moment) {
    const requests: Json[] = data.toolRequests ?? []
    const { line } = moment.ref

    for (const { toolCallId: id, name, mcpServerName: server } of requests) {
      if (!id) recordCall(this.session, { id, name, line, server })
      else if (!this.tools.has(id)) {
        this.tools.set(id, { name, batch: String(data.messageId), line, server })
      }
    }

    const text = String(data.content ?? '')
    const hasText = text.trim() !== ''

    if (hasText || requests.length) this.emit(moment, { type: 'agent' })
    if (hasText && !requests.length) this.emit(moment, { type: 'turn_end', lastText: text })
  }

  private readToolStart(data: Json) {
    const tool = this.tools.get(data.toolCallId)
    if (tool && data.mcpServerName) tool.server = data.mcpServerName
  }

  private readToolResult(data: Json, moment: Moment) {
    if (data.success || !String(data.error?.message ?? '').startsWith(REFUSED)) return

    const unknown = { name: '', batch: `${this.file}:${moment.ref.line}` }
    const { name, batch } = this.tools.get(data.toolCallId) ?? unknown

    this.emit(moment, { type: 'refused', tool: TOOL_NAMES[name] ?? name, batch })
  }

  private readAbort(data: Json, moment: Moment) {
    const byPerson = /^user[ _]initiated$/.test(data.reason ?? '')
    const last = this.session.events.at(-1)

    // Some versions write the same stop twice.
    const isRepeated = last?.type === 'turn_stop' && last.byPerson === byPerson

    if (!isRepeated) this.emit(moment, { type: 'turn_stop', byPerson })
    if (byPerson) this.endRun(true)
  }

  /** The totals at a shutdown include every message, so we do not read the tokens of each one. */
  private readTokens() {
    for (const [start, { at, models }] of this.shutdowns) {
      for (const [model, metric] of Object.entries(models)) {
        const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens } = metric?.usage ?? {}
        const counts = [inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens]
        if (!areCounts(counts)) continue

        const input = inputTokens - cacheReadTokens - cacheWriteTokens
        if (input < 0 || !(inputTokens + outputTokens)) continue

        recordUsage(this.session, {
          id: `${start}:${model}`,
          at,
          model,
          input,
          output: outputTokens,
          read: cacheReadTokens,
          unpriced: cacheWriteTokens,
        })
      }
    }
  }
}
