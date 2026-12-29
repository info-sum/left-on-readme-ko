import { readFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { HumanEvent, Kind, Moment, Session } from '../shared/types.ts'
import { LogReader, newSession, readLog, recordCall, TOOL_NAMES } from './log-reader.ts'
import { type Json, readRecords } from './records.ts'

/** The reasons for a cancelled turn that only a person can cause. */
const BY_PERSON = new Set(['mid_turn_abort', 'permission_rejected', 'permission_cancelled'])

type Cancel = { at: number; byPerson: boolean }

export async function readGrok(file: string): Promise<Session> {
  const folder = dirname(file)

  const summary: Json | undefined = await readFile(join(folder, 'summary.json'), 'utf8')
    .then(JSON.parse)
    .catch(() => undefined)

  const { cancels, isSubagent } = await readTurns(join(folder, 'events.jsonl'))

  const reader = new GrokReader(file, cancels)

  reader.session.project = summary?.info?.cwd
  reader.session.kind = isSubagent ? 'subagent' : kindOf(summary?.session_kind)

  if (!summary) reader.session.unreadable = 'This log has no session details.'

  return readLog(reader)
}

function kindOf(sessionKind?: string): Kind {
  // A person can fork a chat. The copy keeps the original times.
  if (!sessionKind || sessionKind === 'fork') return 'main'
  return sessionKind === 'headless' ? 'automatic' : 'subagent'
}

async function readTurns(file: string) {
  const cancels: Cancel[] = []
  let isSubagent = false

  for await (const { record } of readRecords(file)) {
    if (record?.type === 'turn_ended' && record.outcome === 'cancelled') {
      const byPerson = BY_PERSON.has(record.cancellation_category)
      cancels.push({ at: Date.parse(record.ts), byPerson })
    }

    const relationship = record?.type === 'turn_started' && record.session_relationship
    if (relationship && relationship !== 'primary') isSubagent = true
  }

  return { cancels, isSubagent }
}

class GrokReader extends LogReader {
  private readonly cancels: Cancel[]
  private readonly tools = new Map<string, { tool: string; batch: string }>()

  /** A command after ! goes to the terminal, not to the agent, but Grok saves it as a turn. */
  private isShellTurn = false
  private answer = ''

  /** One message can arrive in several parts with the same prompt number. */
  private message: { event: HumanEvent; prompt: unknown } | undefined

  constructor(file: string, cancels: Cancel[]) {
    super(file, newSession({ id: basename(dirname(file)), agent: 'grok', surface: 'terminal' }))
    this.cancels = cancels
  }

  add({ params }: Json, line: number) {
    const update: Json = params?.update ?? {}

    // `timestamp` is the time when the line was saved, which can be many seconds later.
    const at = params?._meta?.agentTimestampMs
    if (typeof at !== 'number') return

    const moment = this.momentOf(at, line)

    if (update.sessionUpdate === 'user_message_chunk') return this.readUser(update, moment)

    if (this.isShellTurn) {
      this.isShellTurn = update.sessionUpdate !== 'turn_completed'
      return
    }

    this.message = undefined
    this.readUpdate(update, moment, params._meta.streamStartMs)
  }

  private readUpdate(update: Json, moment: Moment, streamStart: unknown) {
    switch (update.sessionUpdate) {
      case 'agent_message_chunk':
        this.answer += update.content?.text ?? ''
        if (update.content?.text?.trim()) this.emit(moment, { type: 'agent' })
        return
      case 'tool_call':
        return this.readToolCall(update, moment, `${this.file}|${streamStart}`)
      case 'tool_call_update':
        return this.readToolUpdate(update, moment)
      case 'turn_completed':
        return this.readTurnEnd(update, moment)
      case 'auto_compact_completed':
        return this.emit(moment, { type: 'compacted', manual: false })
    }
  }

  private readUser(update: Json, moment: Moment) {
    this.isShellTurn = !!update.content?._meta?.bash_command
    this.answer = ''

    const text = update.content?.text ?? ''
    const { syntheticPrompt, promptIndex }: Json = update._meta ?? {}
    if (syntheticPrompt || promptIndex === undefined) return this.emit(moment, { type: 'auto' })

    if (this.message?.prompt === promptIndex) {
      this.message!.event.text += text
      return
    }

    const event: HumanEvent = { ...moment, type: 'human', text, queued: false }
    this.message = { event, prompt: promptIndex }
    this.session.events.push(event)
  }

  private readToolCall(update: Json, moment: Moment, batch: string) {
    const id = update.toolCallId
    const tool = update._meta?.['x.ai/tool']
    const name = tool?.name ?? update.title

    if (!id || !this.tools.has(id)) {
      const server = tool?.mcpServerName
      recordCall(this.session, { id, name, line: moment.ref.line, server })
    }

    if (name === 'skill' && typeof update.rawInput?.name === 'string') {
      this.session.skillsUsed.add(update.rawInput.name)
    }

    this.tools.set(id, { tool: TOOL_NAMES[name] ?? String(name), batch })
    this.answer = ''
    this.emit(moment, { type: 'agent' })
  }

  private readToolUpdate(update: Json, moment: Moment) {
    if (update._meta?.toolNotRun !== 'rejected') return

    const unknown = { tool: '', batch: `${this.file}:${moment.ref.line}` }
    this.emit(moment, { type: 'refused', ...(this.tools.get(update.toolCallId) ?? unknown) })
  }

  private readTurnEnd(update: Json, moment: Moment) {
    if (update.stop_reason === 'end_turn') {
      return this.emit(moment, { type: 'turn_end', lastText: this.answer })
    }

    const cancel = this.cancels.findLast(({ at }) => at <= moment.at)
    const byPerson = update.stop_reason === 'cancelled' && !!cancel?.byPerson

    this.emit(moment, { type: 'turn_stop', byPerson })
  }
}
