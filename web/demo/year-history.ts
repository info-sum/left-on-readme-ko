import type { Prompt } from '../../src/logs/typed-history.ts'
import type { Agent } from '../../src/shared/agents.ts'
import { present, sum } from '../../src/shared/collections.ts'
import { DAY_MS } from '../../src/shared/time.ts'
import { YEAR } from './dates.ts'
import { FixedRandom } from './random.ts'

const dayOf = (month: number, date: number) =>
  Math.round((Date.UTC(YEAR, month - 1, date) - Date.UTC(YEAR, 0, 1)) / DAY_MS)

type Span = { from: number; to: number }

const isWithin = (day: number, { from, to }: Span) => day >= from && day <= to

const LAST_DAY = dayOf(12, 29)
const HOLIDAY: Span = { from: dayOf(8, 8), to: dayOf(8, 30) }
const STREAK: Span = { from: dayOf(10, 12), to: dayOf(11, 11) }
const LONGEST_OTHER_STREAK = 11
const BUSIEST = { day: dayOf(3, 14), messages: 97 }
const MESSAGES_PER_CHAT = 9

const CODEX_SHARE = [0, 0, 0.04, 0.1, 0.22, 0.74, 0.86, 0.9, 0.78, 0.24, 0.12, 0.08]
const MESSAGES_PER_DAY = [14, 17, 22, 18, 15, 19, 14, 9, 16, 22, 21, 17]

const HOUR_WEIGHTS = [
  36, 24, 12, 5, 2, 0, 0, 3, 9, 20, 26, 24, 12, 15, 23, 25, 22, 17, 10, 13, 24, 34, 42, 38,
]

const PROJECTS: (Span & { name: string })[] = [
  { name: 'invoice-app', from: dayOf(1, 3), to: dayOf(2, 20) },
  { name: 'invoice-app-2', from: dayOf(2, 16), to: dayOf(4, 9) },
  { name: 'snake-game', from: dayOf(3, 20), to: dayOf(4, 30) },
  { name: 'invoice-app-final', from: dayOf(4, 7), to: dayOf(6, 14) },
  { name: 'blog-engine', from: dayOf(5, 25), to: dayOf(7, 19) },
  { name: 'portfolio', from: dayOf(6, 2), to: dayOf(12, 29) },
  { name: 'side-project-7', from: dayOf(9, 1), to: dayOf(12, 11) },
  { name: 'todo-app-final-v3', from: dayOf(10, 1), to: dayOf(12, 29) },
  { name: 'landing-page-v9', from: dayOf(11, 9), to: dayOf(12, 28) },
]

const REPEATED = [
  { text: 'continue', times: 212 },
  { text: 'still broken', times: 58 },
  { text: 'why', times: 41 },
  { text: 'make it pop', times: 17 },
]

const STARTS = [
  'Fix',
  'Rename',
  'Explain',
  'Rewrite',
  'Move',
  'Look at',
  'Undo what you did to',
  'Speed up',
  'Simplify',
  'Tell me why I wrote',
]

const THINGS = [
  'the login page',
  'the invoice table',
  'the import',
  'the menu on a phone',
  'the empty state',
  'the snake',
  'the settings page',
  'the price list',
  'the date picker',
  'the button that jumps',
]

const ENDS = [
  '',
  'and keep the names the same',
  'the way it worked yesterday',
  'without a new package',
  'and show me the result',
  'but only on small screens',
  'before I go to bed',
  'like I have not slept, because I have not slept',
]

const EXTRAS = [
  { text: 'Run the tests and tell me what fails.', share: 13 },
  { text: 'Do not push anything yet.', share: 9 },
  { text: 'Show me a plan before you edit.', share: 7 },
  { text: 'please', share: 31 },
  { text: 'thanks', share: 14 },
  { text: 'wtf', share: 9 },
  { text: 'What did you change?', share: 90 },
]

const EXTRA_WEIGHTS = EXTRAS.map(({ share }) => share)
const NO_EXTRA_WEIGHT = 1000 - sum(EXTRA_WEIGHTS)

/**
 * Only the messages are made up. `src/reports/year.ts` does the
 * counting, as it does for a real person.
 */
export function examplePrompts(): Prompt[] {
  const random = new FixedRandom(YEAR)
  const prompts: Prompt[] = []
  let daysInRow = 0

  for (let day = 0; day <= LAST_DAY; day++) {
    if (isActive(day, daysInRow, random)) {
      daysInRow++
      prompts.push(...promptsOn(day, random))
    } else {
      daysInRow = 0
    }
  }

  repeatSome(prompts, random)

  return prompts.sort((a, b) => a.at - b.at)
}

const dateOf = (day: number) => new Date(YEAR, 0, 1 + day)
const isWeekend = (day: number) => dateOf(day).getDay() % 6 === 0

function isActive(day: number, daysInRow: number, random: FixedRandom): boolean {
  if (isWithin(day, HOLIDAY)) return false
  if (isWithin(day, STREAK) || day === BUSIEST.day) return true
  if (daysInRow >= LONGEST_OTHER_STREAK) return false

  const isLucky = random.next() > (isWeekend(day) ? 0.5 : 0.12)
  const isNextToStreak = day === STREAK.from - 1 || day === STREAK.to + 1

  return isLucky && !isNextToStreak
}

function promptsOn(day: number, random: FixedRandom): Prompt[] {
  const date = dateOf(day)
  const month = date.getMonth()
  const length = messagesOn(day, month, random)
  const chatCount = 1 + Math.floor(length / MESSAGES_PER_CHAT)

  const agents = Array.from(
    { length: chatCount },
    (): Agent => (random.next() < CODEX_SHARE[month]! ? 'codex' : 'claude'),
  )

  const openProjects = PROJECTS.filter((project) => isWithin(day, project))
  const projects = agents.map(() => random.itemOf(openProjects)?.name)

  return Array.from({ length }, (_, n) => {
    const chat = n % chatCount
    const hour = random.indexByWeight(HOUR_WEIGHTS)
    const project = projects[chat]

    return {
      at: new Date(YEAR, month, date.getDate(), hour, random.below(60)).getTime(),
      agent: agents[chat]!,
      text: inventMessage(random),
      chat: `${day}-${chat}`,
      project: project && `/code/${project}`,
    }
  })
}

function messagesOn(day: number, month: number, random: FixedRandom): number {
  if (day === BUSIEST.day) return BUSIEST.messages

  const pace = MESSAGES_PER_DAY[month]! * (isWeekend(day) ? 0.7 : 1.1)
  return Math.max(1, Math.round(pace * (0.25 + random.next() * 1.6)))
}

function inventMessage(random: FixedRandom): string {
  const extra = EXTRAS[random.indexByWeight([NO_EXTRA_WEIGHT, ...EXTRA_WEIGHTS]) - 1]
  const words = [random.itemOf(STARTS), random.itemOf(THINGS), random.itemOf(ENDS)]
  return present([present(words).join(' '), extra?.text]).join('. ')
}

function repeatSome(prompts: Prompt[], random: FixedRandom) {
  const shuffled = prompts
    .map((prompt) => ({ prompt, order: random.next() }))
    .sort((a, b) => a.order - b.order)

  for (const { text, times } of REPEATED) {
    for (const { prompt } of shuffled.splice(0, times)) prompt.text = text
  }
}
