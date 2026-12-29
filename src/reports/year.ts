import { homedir } from 'node:os'
import { basename } from 'node:path'
import { type Prompt, withoutMarks } from '../logs/typed-history.ts'
import { emptyLists } from '../metrics/activity.ts'
import { priceOf } from '../metrics/bill.ts'
import { requestsIn } from '../metrics/requests.ts'
import {
  countWords,
  MAX_REPEATED_LENGTH,
  MAX_WORD_COUNT_LENGTH,
  normalize,
  ownWords,
  PATTERNS,
  repeatedTexts,
} from '../metrics/style.ts'
import { firstTime, increment, median, sum } from '../shared/collections.ts'
import { chooseStatus, type Status } from '../shared/labels.ts'
import { isReadable } from '../shared/sessions.ts'
import { shorten } from '../shared/text.ts'
import { DAY_MS, dayNumber, localTimeZone } from '../shared/time.ts'
import type { Agent, Session } from '../shared/types.ts'

/** With fewer messages than this in a month, one busy evening could decide your main agent. */
const ENOUGH_IN_MONTH = 10

/** A project counts as left when it had this many messages, and then nothing for this many days. */
const REAL_PROJECT = 15
const SILENT_DAYS = 60

/** The same request in this many chats is a habit. */
const MIN_CHATS_FOR_HABIT = 3
const LATE_UNTIL_MINUTE = 5 * 60

/** Days are numbers from 0, which is 1 January. All times use the time zone of this computer. */
export type Stretch = { days: number; from: number; to: number }
export type Project = { name: string; prompts: number; days: number; first: number; last: number }

export type Month = {
  prompts: number
  agents: Partial<Record<Agent, number>>
  median: number
  checked: number
  nice: number
  swear: number
}

export type Era = { agent: Agent; from: number; to: number; prompts: number }

export type Habit = {
  rule: string
  chats: number
  known: boolean
  said: { at: number; text: string }[]
}

type AgentCount = { agent: Agent; prompts: number }

export type Year = {
  year: number

  /**
   * The number of days in the year, and today's place in it. After the year
   * ends, `today` is the last day.
   */
  length: number
  today: number
  since: number
  until: number
  prompts: number
  chats: number
  words: number
  days: number[]

  /**
   * The agent that you wrote to most on each day, as a place in `agents`.
   * -1 is a day without messages.
   */
  main: number[]
  active: number
  streak: Stretch

  /** The longest time with no messages between two active days. */
  gap?: Stretch
  busiest: { day: number; prompts: number }
  hours: number[]
  weekdays: number[]
  late: { prompts: number; latest?: number }
  agents: AgentCount[]
  months: Month[]

  /** The agent that you used most, in runs of months. Two or more mean that you switched. */
  eras: Era[]
  projects: {
    count: number
    all: number
    top: Project[]
    left: Project[]
  }
  said: {
    checked: number
    nice: number
    swear: number
    questions: number
    goAheads: number
    corrections: number
    repeated: { text: string; count: number }[]
  }
  first: { at: number; agent: Agent; text: string }
  habits: Habit[]

  /** Finished messages in saved sessions in which the agent told you that you were right. */
  flattery?: { count: number; since: number }

  /** The tokens of this year in all saved sessions, with subagents. */
  price?: ReturnType<typeof priceOf>
  label: Status

  /** Agents without a list of messages on this computer, so only their saved sessions count. */
  partial: Agent[]
  zone: string
}

/** In January and February, the interesting year is the one that just ended. */
export function yearFor(now: number): number {
  const date = new Date(now)
  return date.getMonth() < 2 ? date.getFullYear() - 1 : date.getFullYear()
}

/** Everything about one year. It is undefined when the year has no messages. */
export function yearOf(
  prompts: Prompt[],
  sessions: Session[],
  now: number,
  year = yearFor(now),
): Year | undefined {
  const isInYear = (at: number) => at <= now && new Date(at).getFullYear() === year
  const inYear = prompts.filter((prompt) => isInYear(prompt.at))
  const [first] = inYear
  if (!first) return

  const counts = new YearCounts(year)
  for (const prompt of inYear) counts.add(prompt)

  counts.setMedians()

  const { days, months, said, late } = counts
  const newYear = firstDayOf(year)
  const today = Math.min(days.length - 1, dayNumber(now) - newYear)

  const agents = [...counts.agents]
    .map(([agent, count]) => ({ agent, prompts: count }))
    .sort((a, b) => b.prompts - a.prompts)

  const repeated = repeatedTexts(counts.shortTexts).slice(0, 5)
  const mostInDay = Math.max(...days)

  const nextYear = new Date(year + 1, 0, 1).getTime()
  const later = prompts.filter(({ at }) => at >= nextYear && at <= now)

  return {
    year,
    length: days.length,
    today,
    since: first.at,
    until: inYear.at(-1)!.at,
    prompts: inYear.length,
    chats: counts.chats.size,
    words: sum(counts.lengths.flat()),
    days,
    main: counts.agentsByDay.map((day) => mainAgentOf(day, agents)),
    active: days.filter(Boolean).length,
    ...stretchesOf(days),
    busiest: { day: days.indexOf(mostInDay), prompts: mostInDay },
    hours: counts.hours,
    weekdays: counts.weekdays,
    late,
    agents,
    months,
    eras: erasOf(months),
    projects: projectsOf(inYear, later, newYear, today),
    said: { ...said, repeated },
    first: { at: first.at, agent: first.agent, text: shorten(withoutMarks(first.text), 220) },
    habits: habitsOf(inYear),
    flattery: flatteryOf(sessions, isInYear),
    price: priceOf(sessions, isInYear),
    // The history has no stops and no silences, so the label uses only the
    // habits in your words and hours.
    label: chooseStatus({
      messages: inYear.length,
      replies: inYear.length,
      medianReplyMs: 0,
      conversations: Math.max(1, counts.chats.size),
      finished: 1,
      nice: said.nice,
      swears: said.swear,
      confused: counts.confused,
      late: late.prompts,
      leftOnRead: 0,
      fights: 0,
      topRepeat: repeated[0]?.count ?? 0,
      words: median(counts.lengths.flat()),
    }),
    partial: agents
      .map(({ agent }) => agent)
      .filter((agent) => inYear.every((prompt) => prompt.agent !== agent || prompt.saved)),
    zone: localTimeZone(),
  }
}

const firstDayOf = (year: number) => Date.UTC(year, 0, 1) / DAY_MS

const GO_AHEAD =
  /^(?:yes|yep|yeah|ok|okay|sure|go|go ahead|do it|yes please|yes go ahead|continue|proceed|go on|keep going|sounds good|lgtm)$/

const CORRECTION =
  /^(?:no(?! (?:problem|worries|rush|need|thanks)\b)|nope|wait|stop|actually|instead|undo|revert|that s wrong|that is wrong|not what i|still not|still doesn t|it s still|wrong)\b/

class YearCounts {
  private readonly newYear: number
  readonly days: number[]
  readonly agentsByDay: Map<Agent, number>[]
  readonly hours = Array<number>(24).fill(0)
  readonly weekdays = Array<number>(7).fill(0)

  readonly months: Month[] = Array.from({ length: 12 }, () => ({
    prompts: 0,
    agents: {},
    median: 0,
    checked: 0,
    nice: 0,
    swear: 0,
  }))

  readonly lengths = emptyLists(12)
  readonly agents = new Map<Agent, number>()
  readonly chats = new Set<string>()
  readonly shortTexts = new Map<string, number>()
  readonly said = { checked: 0, nice: 0, swear: 0, questions: 0, goAheads: 0, corrections: 0 }
  readonly late: Year['late'] = { prompts: 0 }
  confused = 0
  private latestMinute = -1

  constructor(year: number) {
    this.newYear = firstDayOf(year)

    const length = firstDayOf(year + 1) - this.newYear
    this.days = Array<number>(length).fill(0)
    this.agentsByDay = this.days.map(() => new Map())
  }

  add({ at, agent, chat, text }: Prompt) {
    this.addTime(at, agent)
    increment(this.agents, agent)

    if (chat) this.chats.add(`${agent}|${chat}`)

    // Longer messages usually contain pasted text, so they count as messages and not as words.
    if (text.length <= MAX_WORD_COUNT_LENGTH) this.addWords(text, new Date(at).getMonth())
  }

  private addTime(at: number, agent: Agent) {
    const date = new Date(at)
    const day = dayNumber(at) - this.newYear
    const month = this.months[date.getMonth()]!

    this.days[day]!++
    increment(this.agentsByDay[day]!, agent)
    this.hours[date.getHours()]!++
    this.weekdays[(date.getDay() + 6) % 7]!++
    month.prompts++
    month.agents[agent] = (month.agents[agent] ?? 0) + 1

    const minute = date.getHours() * 60 + date.getMinutes()
    if (minute >= LATE_UNTIL_MINUTE) return

    this.late.prompts++

    if (minute <= this.latestMinute) return

    this.latestMinute = minute
    this.late.latest = at
  }

  private addWords(typed: string, monthIndex: number) {
    const text = ownWords(withoutMarks(typed))
    const words = countWords(text)
    if (!words) return

    const { said } = this
    const month = this.months[monthIndex]!
    const lengths = this.lengths[monthIndex]!

    lengths.push(words)
    said.checked++
    month.checked++

    if (PATTERNS.nice.test(text)) {
      said.nice++
      month.nice++
    }

    if (PATTERNS.swear.test(text)) {
      said.swear++
      month.swear++
    }

    if (PATTERNS.confused.test(text)) this.confused++
    if (/[?？]\s*$/.test(text)) said.questions++

    const plain = normalize(text)
    if (GO_AHEAD.test(plain)) said.goAheads++
    if (CORRECTION.test(plain)) said.corrections++
    if (typed.length <= MAX_REPEATED_LENGTH) increment(this.shortTexts, plain)
  }

  setMedians() {
    for (const [index, month] of this.months.entries()) month.median = median(this.lengths[index]!)
  }
}

/**
 * The place in `agents` of the one that you wrote to most. On an even day, the agent
 * that you use more in the year wins.
 */
function mainAgentOf(day: Map<Agent, number>, agents: AgentCount[]): number {
  if (!day.size) return -1

  const counts = agents.map(({ agent }) => day.get(agent) ?? 0)
  return counts.indexOf(Math.max(...counts))
}

function stretchesOf(days: number[]): { streak: Stretch; gap?: Stretch } {
  const active = days.flatMap((prompts, day) => (prompts ? [day] : []))
  let streak: Stretch = { days: 0, from: 0, to: 0 }
  let gap: Stretch | undefined
  let from = active[0]!
  let before = from

  for (const day of active) {
    const missed = day - before - 1

    if (missed > 0) {
      if (missed > (gap?.days ?? 0)) gap = { days: missed, from: before + 1, to: day - 1 }
      from = day
    }

    const length = day - from + 1
    if (length > streak.days) streak = { days: length, from, to: day }

    before = day
  }

  return { streak, gap }
}

function erasOf(months: Month[]): Era[] {
  const eras: Era[] = []

  for (const [month, { prompts: total, agents }] of months.entries()) {
    if (total < ENOUGH_IN_MONTH) continue

    const counts = Object.entries(agents) as [Agent, number][]
    const [agent, prompts] = counts.reduce((a, b) => (b[1] > a[1] ? b : a))
    const last = eras.at(-1)

    if (last?.agent === agent) {
      last.to = month
      last.prompts += prompts
    } else {
      eras.push({ agent, from: month, to: month, prompts })
    }
  }

  return eras
}

/** A worktree is a copy of a project, not another project. */
const folderOf = (path: string) =>
  path
    .replaceAll('\\', '/')
    .replace(/\/\.claude\/worktrees\/.*$/, '')
    .replace(/\/+$/, '')

const nameOf = (folder: string) => (folder === homedir() ? 'Home folder' : basename(folder) || '/')

const byFolder = (prompts: Prompt[]) =>
  Map.groupBy(
    prompts.filter((prompt) => prompt.project),
    (prompt) => folderOf(prompt.project!),
  )

/** You did not leave a project with a message in `later`. */
function projectsOf(
  prompts: Prompt[],
  later: Prompt[],
  newYear: number,
  today: number,
): Year['projects'] {
  const usedLater = byFolder(later)

  const projects = [...byFolder(prompts)]
    .map(([folder, inFolder]) => {
      const days = inFolder.map(({ at }) => dayNumber(at) - newYear)

      const project: Project = {
        name: nameOf(folder),
        prompts: inFolder.length,
        days: new Set(days).size,
        first: days[0]!,
        last: days.at(-1)!,
      }

      return { folder, project }
    })
    .sort((a, b) => b.project.prompts - a.project.prompts)

  const isLeft = ({ folder, project }: (typeof projects)[number]) =>
    project.prompts >= REAL_PROJECT && today - project.last >= SILENT_DAYS && !usedLater.has(folder)

  const topFive = (chosen: typeof projects) => chosen.slice(0, 5).map(({ project }) => project)

  return {
    count: projects.length,
    all: sum(projects.map(({ project }) => project.prompts)),
    top: topFive(projects),
    left: topFive(projects.filter(isLeft)),
  }
}

function habitsOf(prompts: Prompt[]): Habit[] {
  type Found = { rule: string; known: boolean; chats: Map<string, { at: number; text: string }> }

  const habits = new Map<string, Found>()

  for (const { agent, chat, at, text: typed } of prompts) {
    if (!chat || typed.length > MAX_WORD_COUNT_LENGTH) continue

    for (const { text, rule } of requestsIn(withoutMarks(typed))) {
      const key = rule ?? normalize(text)
      const habit = habits.get(key) ?? { rule: rule ?? text, known: !!rule, chats: new Map() }

      habits.set(key, habit)
      habit.chats.set(`${agent}|${chat}`, { at, text })
    }
  }

  return [...habits.values()]
    .filter(({ chats }) => chats.size >= MIN_CHATS_FOR_HABIT)
    .map(({ rule, known, chats }) => ({
      rule,
      known,
      chats: chats.size,
      said: [...chats.values()].slice(-3).reverse(),
    }))
    .sort((a, b) => b.chats - a.chats)
    .slice(0, 8)
}

const YOU_ARE_RIGHT = /\byou(?:['’]re| are) (?:absolutely |completely |totally |quite )?right\b/i

function flatteryOf(sessions: Session[], isInYear: (at: number) => boolean): Year['flattery'] {
  const isNew = firstTime()
  let count = 0
  let since = Infinity

  for (const { agent, events } of sessions.filter(isReadable)) {
    for (const event of events) {
      if (event.type !== 'turn_end' || !isInYear(event.at)) continue

      since = Math.min(since, event.at)
      if (YOU_ARE_RIGHT.test(event.lastText) && isNew(`${agent}|${event.at}`)) count++
    }
  }

  return count ? { count, since } : undefined
}
