/** What both versions of OpenCode have in common: how they save an answer and its tokens. */
import type { EventDetails, Session } from '../shared/types.ts'
import { areCounts, recordCall, recordUsage } from './log-reader.ts'

export const REFUSED = 'The user rejected permission to use this specific tool call'

export type Part = {
  type: string
  text?: string
  skill?: string
  status?: string
  start?: number
  end?: number
}

export type Answer<P extends Part> = {
  id: string
  ref: { file: string; line: number }
  parts: P[]
  created: number
  completed?: number
  finish?: string

  /** Any error, also when somebody stopped the answer. */
  hasError: boolean

  /** Set when somebody stopped the answer. */
  stopped?: { byPerson: boolean }

  /** The times that we use when the first part, or the whole answer, has none. */
  startFallback: number
  endFallback: number
}

const hasText = (part: Part) => part.type === 'text' && !!part.text?.trim()

export function recordTools<P extends Part>(
  session: Session,
  parts: P[],
  describe: (tool: P) => { id: unknown; name: unknown; line: number; server?: unknown },
) {
  for (const part of parts) {
    if (part.type !== 'tool') continue

    const tool = describe(part)
    recordCall(session, tool)

    const isSkill = tool.name === 'skill' && part.status === 'completed'
    if (isSkill && typeof part.skill === 'string') session.skillsUsed.add(part.skill)
  }
}

/**
 * `refusedTool` returns the name of a tool that the person refused, and
 * nothing for all other tools.
 */
export function addAnswer<P extends Part>(
  { events }: Session,
  answer: Answer<P>,
  refusedTool: (tool: P) => string | undefined,
) {
  const { ref, parts, created } = answer
  const work = parts.find((part) => part.type === 'tool' || hasText(part))

  if (work) {
    const at = (work.type === 'tool' ? work.start : work.end) ?? answer.startFallback
    events.push({ at, ref, type: 'agent' })
  }

  for (const part of parts) {
    const tool = part.type === 'tool' && part.status === 'error' ? refusedTool(part) : undefined
    if (tool === undefined) continue

    const at = part.end ?? answer.completed ?? created
    events.push({ at, ref, type: 'refused', tool, batch: answer.id })
  }

  const end = endOf(answer)
  if (end) events.push({ at: answer.completed ?? answer.endFallback, ref, ...end })
}

function endOf<P extends Part>(answer: Answer<P>): EventDetails | undefined {
  const { stopped, finish, completed, hasError, parts } = answer
  if (stopped) return { type: 'turn_stop', byPerson: stopped.byPerson }

  if (finish === 'stop' && completed && !hasError) {
    const text = parts.filter(hasText).map((part) => part.text)
    return { type: 'turn_end', lastText: text.join('\n') }
  }

  // The answer failed, was cut, or never finished, for example because the app closed.
  const isCut = finish && !['tool-calls', 'unknown'].includes(finish)
  if (hasError || !completed || isCut) return { type: 'turn_stop', byPerson: false }
}

/** `isReasoningApart` is true when we know that the output leaves out the reasoning. */
export function recordTokens(
  session: Session,
  message: { created: number; model?: string; tokens?: string },
  isReasoningApart = false,
) {
  if (!message.tokens || !Number.isFinite(message.created)) return

  const saved = JSON.parse(message.tokens)
  const { input, output, reasoning = 0, cache } = saved
  const read = cache?.read
  const write = cache?.write

  const base = {
    // A fork copies the answers with new ids but with the same times.
    id: `at:${message.created}`,
    at: message.created,
    model: typeof message.model === 'string' ? message.model : undefined,
  }

  const sum = input + output + read + write
  const total = saved.total ?? (isReasoningApart ? sum + reasoning : undefined)
  const answer = outputWithReasoning({ sum, output, reasoning, total })

  if (areCounts([input, output, read, write, reasoning]) && answer !== undefined) {
    if (sum || total)
      recordUsage(session, { ...base, input, output: answer, read, unpriced: write })
  } else if (Number.isSafeInteger(total) && total > 0) {
    recordUsage(session, { ...base, input: 0, output: 0, read: 0, unpriced: total })
  }
}

type Tokens = { sum: number; output: number; reasoning: number; total?: number }

/**
 * Versions differ on whether the output already includes the reasoning.
 * The total says which one it is.
 * Older versions save no total. Then the reasoning may be missing here, which
 * is better than losing the answer.
 * It is undefined when the numbers do not add up.
 */
function outputWithReasoning({ sum, output, reasoning, total }: Tokens): number | undefined {
  if (total === sum + reasoning) return output + reasoning
  if (total === sum || total === undefined) return output
}
