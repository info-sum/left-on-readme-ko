import type { Session } from '../../src/shared/types.ts'
import { minutes } from './dates.ts'
import { demoSessions } from './sessions.ts'

const sizeOf = (chat: number) => {
  if (chat % 4) return 0
  return chat === 12 ? 14 : 2 + (chat % 5)
}

const STEPS = 9
const SERVERS = ['github', undefined, undefined, undefined, 'docs']

/**
 * The subagents in the sample data. They start one after another, and most
 * of them work at the same time.
 */
export const demoCrew = (): Session[] =>
  demoSessions().flatMap((chat, number) =>
    Array.from({ length: sizeOf(number) }, (_, worker) => crewMember(chat, worker)),
  )

function crewMember(chat: Session, worker: number): Session {
  const id = `${chat.id}-${worker}`
  const start = chat.events[0]!.at + minutes(1 + 0.8 * worker)
  const { model } = chat.usage![0]!

  return {
    id,
    agent: chat.agent,
    kind: 'subagent',
    parent: chat.id,
    surface: 'unknown',
    project: chat.project,
    badLines: 0,
    skillsUsed: new Set(),
    events: Array.from({ length: STEPS + (worker % 4) }, (_, line) => ({
      type: 'agent',
      at: start + minutes(1.5 * line),
      ref: { file: id, line },
    })),
    calls: Array.from({ length: 6 + worker }, (_, call) => ({
      id: `${id}-${call}`,
      server: SERVERS[call % 7],
    })),
    usage: [
      {
        id,
        at: start,
        model: chat.agent === 'claude' && worker % 2 ? 'claude-haiku-5-5' : model,
        input: 21_000 + 900 * worker,
        read: 640_000 + 31_000 * worker,
        output: 7_000 + 300 * worker,
      },
    ],
  }
}
