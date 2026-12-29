import type { Agent } from '../../src/shared/agents.ts'
import type { Event, Session, Usage } from '../../src/shared/types.ts'
import { seconds, YEAR } from './dates.ts'

const CLAUDE_CHATS = 64
const CODEX_CHATS = 37

const ACTIVE_DAYS = [
  0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 23, 24, 25, 26, 27, 28, 29,
]

const HOURS = [1, 10, 12, 11, 22, 15, 9, 23, 0, 21, 16, 14, 17, 22, 8, 2, 18]

const PROJECTS = [
  'portfolio',
  'todo-app-final-v3',
  'side-project-7',
  'portfolio',
  'snake-game',
  'landing-page-v9',
]

const SKILLS = ['review', 'browser', 'debug', 'review', 'test', 'design']

const SERVERS = [
  'github',
  'figma',
  'linear',
  'github',
  'docs',
  'slack',
  'notion',
  'github',
  'figma',
]

const itemAt = <Item>(items: Item[], index: number) => items[index % items.length]!

export const demoSessions = (): Session[] =>
  Array.from({ length: CLAUDE_CHATS + CODEX_CHATS }, (_, number) => sessionFor(number))

function sessionFor(number: number): Session {
  const id = String(number)
  const agent: Agent = number < CLAUDE_CHATS ? 'claude' : 'codex'
  const hour = itemAt(HOURS, number)
  const date = 21 + itemAt(ACTIVE_DAYS, number)
  const start = new Date(YEAR, 10, date, hour, number % 41).getTime()

  return {
    id,
    agent,
    kind: 'main',
    surface: 'terminal',
    project: itemAt(PROJECTS, number),
    events: eventsFor(number, agent, start, messageFor(agent, hour)),
    badLines: 0,
    skillsUsed: new Set([itemAt(SKILLS, number)]),
    calls: Array.from({ length: 12 + (number % 23) }, (_, call) => ({
      id: String(call),
      server: call % 4 ? undefined : itemAt(SERVERS, number + call),
    })),
    servers: agent === 'claude' ? new Set([...SERVERS, 'postgres', 'sentry']) : undefined,
    usage: usageFor(number, agent, start),
  }
}

/** Each answer reads the whole chat again, so a long chat costs more with every answer. */
const usageFor = (number: number, agent: Agent, start: number): Usage[] =>
  Array.from({ length: 10 + ((number * 7) % 29) }, (_, answer) => ({
    id: `line:${answer}`,
    at: start + seconds(20) * answer,
    model: modelFor(number, agent),
    input: 2_000 + 90 * number,
    write60: agent === 'claude' ? 6_000 : 0,
    read: 24_000 + 9_500 * answer,
    output: 900 + 40 * (number % 30),
  }))

/** Some saved chats do not say which model answered, so they have no price. */
function modelFor(number: number, agent: Agent): string | undefined {
  if (agent === 'claude') return 'claude-opus-5-5'
  return number % 11 ? 'gpt-5.4' : undefined
}

function messageFor(agent: Agent, hour: number): string {
  if (hour < 5) return 'Try that again'
  if (agent === 'claude') return 'Can you check the layout on a phone and show me the result?'

  return 'Check the layout on a phone'
}

function eventsFor(number: number, agent: Agent, start: number, text: string): Event[] {
  const file = String(number)

  const events: Event[] = Array.from({ length: agent === 'claude' ? 10 : 7 }, (_, line) => ({
    type: 'human',
    at: start + seconds(45) * line + number,
    text,
    queued: false,
    ref: { file, line },
  }))

  if (number % 5 === 0) {
    const ref = { file, line: 20 }
    events.push({ type: 'turn_stop', at: start + seconds(9), byPerson: true, ref })
  }

  return events
}
