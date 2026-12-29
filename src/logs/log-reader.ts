import type { Call, EventDetails, Moment, Session, Usage } from '../shared/types.ts'
import { type Json, readRecords, type Skim } from './records.ts'

type NewSession = Pick<Session, 'id' | 'agent'> & Partial<Session>

export const newSession = (details: NewSession): Session => ({
  surface: 'unknown',
  kind: 'main',
  skillsUsed: new Set(),
  events: [],
  badLines: 0,
  ...details,
})

/** Different agents have different names for the same two tools. */
export const TOOL_NAMES: Record<string, string> = {
  exit_plan_mode: 'ExitPlanMode',
  ask_user: 'AskUserQuestion',
  ask_user_question: 'AskUserQuestion',
}

/**
 * True for whole numbers from 0. Logs can hold anything, so we check each count before we use it.
 */
export const areCounts = (values: unknown[]): values is number[] =>
  values.every((value) => Number.isSafeInteger(value) && (value as number) >= 0)

export const optionalString = (value: unknown) =>
  typeof value === 'string' && value ? value : undefined

export const recordUsage = (session: Session, usage: Usage) => {
  session.usage ??= []
  session.usage.push(usage)
}

/** The MCP server in the name of a tool, such as "docs" in "mcp__docs__search". */
export const serverIn = (tool: unknown) =>
  typeof tool === 'string' ? /^mcp__([\w.-]+?)__.+/.exec(tool)?.[1] : undefined

/**
 * Keeps a request to use a tool, with its MCP server when the log or the name of the tool has one.
 */
export function recordCall(
  session: Session,
  call: { id: unknown; name: unknown; line: number; server?: unknown },
): Call {
  session.calls ??= []

  const explicit = typeof call.server === 'string' ? call.server.trim() : ''

  const saved = {
    id: optionalString(call.id) ?? `line:${call.line}:${session.calls.length}`,
    server: explicit || serverIn(call.name),
  }

  session.calls.push(saved)

  return saved
}

/** Agents open a skill by reading its file, so the path in a command names the skill. */
export function recordSkillsIn(session: Session, input: unknown) {
  const text = typeof input === 'string' ? input : JSON.stringify(input ?? '')
  for (const [, skill] of text.matchAll(/skills\/([\w.-]+)\/SKILL\.md/g)) {
    session.skillsUsed.add(skill!)
  }
}

/** Turns the records of one log into a session. Each agent has its own reader. */
export abstract class LogReader {
  readonly session: Session
  readonly file: string

  constructor(file: string, session: Session) {
    this.file = file
    this.session = session
  }

  abstract add(record: Json, line: number): void

  finish(): void {}

  protected momentOf(at: number, line: number): Moment {
    return { at, ref: { file: this.file, line } }
  }

  protected emit(moment: Moment, event: EventDetails) {
    this.session.events.push({ ...moment, ...event })
  }
}

/**
 * An agent can change its format at any time. Then one odd record must
 * not hide the rest of the chat.
 */
function isRead(reader: LogReader, record: Json, line: number): boolean {
  try {
    reader.add(record, line)
    return true
  } catch {
    return false
  }
}

export async function readLog(reader: LogReader, skim?: Skim): Promise<Session> {
  for await (const { line, record } of readRecords(reader.file, skim)) {
    if (!record || !isRead(reader, record, line)) reader.session.badLines++
  }

  reader.finish()

  return reader.session
}
