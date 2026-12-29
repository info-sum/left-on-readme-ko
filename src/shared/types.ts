import type { Agent } from './agents.ts'

export type { Agent }

export type Surface = 'terminal' | 'desktop' | 'unknown'
export type Kind = 'main' | 'subagent' | 'automatic'

/** The place in a log that proves something. */
export type Ref = { file: string; line: number }
export type Moment = { at: number; ref: Ref }

export type EventDetails =
  // `queued` messages were sent while the agent was still working.
  | { type: 'human'; text: string; queued: boolean }
  | { type: 'auto' }
  | { type: 'agent' }
  | { type: 'turn_start' }
  | { type: 'turn_end'; lastText: string }
  // `byPerson` is false for errors, closed apps, and text that we cannot attribute.
  | { type: 'turn_stop'; byPerson: boolean }
  // `batch` is the agent message that asked for the action. `wasRunning` is true
  // when the person stopped it halfway.
  | { type: 'refused'; tool: string; batch: string; wasRunning?: boolean }
  | { type: 'compacted'; manual: boolean }

export type Event = Moment & EventDetails
export type HumanEvent = Extract<Event, { type: 'human' }>

export type Call = { id: string; server?: string }

/** Counts do not overlap: input excludes cache reads and writes. Output includes reasoning. */
export type Usage = {
  id: string
  at: number
  model?: string
  input: number
  output: number
  read: number

  /** Cache writes that stay for 5 and for 60 minutes. */
  write5?: number
  write60?: number

  /** Tokens of a kind that has no known price. */
  unpriced?: number

  /** How fast the person wanted the answer, in the words of the log. It can change the price. */
  speed?: string

  /** True when the answer had to come from the United States, which costs more. */
  isUsOnly?: boolean
}

export type Session = {
  id: string
  agent: Agent
  surface: Surface
  kind: Kind

  /** The chat that this one continues, when the log names it. */
  forkedFrom?: string

  /** The chat that started this subagent, when the log names it. */
  parent?: string

  /** The app started it for itself, for example to check a permission. */
  isHelper?: boolean
  project?: string
  version?: string
  instructionChars?: number
  calls?: Call[]
  usage?: Usage[]
  commands?: Set<string>
  skillsUsed: Set<string>

  /** The MCP servers that were connected, used or not. Only Claude Code saves this. */
  servers?: Set<string>
  events: Event[]
  badLines: number

  /** Why human messages cannot be read exactly from this log. */
  unreadable?: string
}
