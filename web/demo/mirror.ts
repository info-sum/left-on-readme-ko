import { mirrorOf } from '../../src/reports/mirror.ts'
import type { Agent } from '../../src/shared/agents.ts'
import type { Event, Session } from '../../src/shared/types.ts'
import { seconds, YEAR } from './dates.ts'

const DAYS = 56

/** From 1 November, so the last weeks are in it. */
const FIRST_MONTH = 10
const CHATS_PER_HOUR = [4, 3, 2, 1, 1, 0, 1, 1, 2, 4, 6, 7, 4, 3, 6, 7, 6, 5, 3, 2, 3, 5, 7, 6]

const TASKS = [
  'checkout',
  'profile',
  'login',
  'search',
  'settings',
  'calendar',
  'billing',
  'export',
]

const REQUESTS = [
  'Check it in a browser.',
  'Add a regression test.',
  'Keep it simple.',
  'Show me a screenshot.',
  'Run the tests.',
]

export function demoMirror() {
  const sessions: Session[] = []

  for (let day = 0; day < DAYS; day++) {
    for (const [hour, volume] of CHATS_PER_HOUR.entries()) {
      const hasChat = (day * 11 + hour * 3) % 9 < volume
      if (hasChat) sessions.push(chatAt(day, hour, sessions.length))
    }
  }

  return mirrorOf(sessions, new Date(YEAR, 11, 26, 23, 59).getTime())
}

function chatAt(day: number, hour: number, number: number): Session {
  const id = String(number)
  const ref = { file: id, line: 1 }
  const task = TASKS[(number + day) % TASKS.length]!
  const agent = agentOf(number, day, hour)
  const start = new Date(YEAR, FIRST_MONTH, day + 1, hour, number % 45).getTime()

  const text = firstMessage(task, agent, day, hour)
  const events: Event[] = [{ type: 'human', at: start, text, queued: false, ref }]

  if (number % 13 === 0) {
    events.push({ type: 'turn_stop', at: start + seconds(8), byPerson: true, ref })
  }

  const { answer, reply } = secondTurn(task, number)

  if (number % 8 < 2) {
    events.push(
      { type: 'turn_end', at: start + seconds(60), lastText: answer, ref },
      { type: 'human', at: start + seconds(90), text: reply, queued: false, ref },
    )
  }

  return {
    agent,
    id,
    kind: 'main',
    surface: 'terminal',
    events,
    badLines: 0,
    skillsUsed: new Set(),
  }
}

function agentOf(number: number, day: number, hour: number): Agent {
  if ((number + day) % 3 === 0) return 'codex'
  return (number + hour) % 5 === 0 ? 'gemini' : 'claude'
}

function firstMessage(task: string, agent: Agent, day: number, hour: number): string {
  if (hour < 5 || hour > 21) return `Fix the ${task} layout`

  const desktop = agent === 'claude' ? ' without changing the layout on desktop' : ''
  const breakpoints = day < DAYS / 2 ? ' and check the other breakpoints too' : ''

  return `The ${task} form jumps when validation fails. Can you keep the button in place${desktop}${breakpoints}?`
}

function secondTurn(task: string, number: number): { answer: string; reply: string } {
  const isTested = number % 2 === 0

  if (isTested) {
    const request = number % 6 === 0 ? REQUESTS[(number / 6) % REQUESTS.length] : REQUESTS[0]
    return { answer: `I fixed the ${task} layout. The tests pass.`, reply: request! }
  }

  return {
    answer: `The ${task} fix is ready. Should I update the snapshots?`,
    reply: number % 3 ? 'Go ahead.' : `What changed on the ${task} screen?`,
  }
}
