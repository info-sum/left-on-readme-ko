import { basename } from 'node:path'
import { firstTime, increment, median, ranked } from '../shared/collections.ts'
import { humanMessages, messageKey, startOf } from '../shared/sessions.ts'
import { dayNumber, localTimeZone } from '../shared/time.ts'
import type { Agent, Session } from '../shared/types.ts'
import { measureFights } from './fights.ts'
import { countWords } from './style.ts'

const NO_FOLDER = 'No folder recorded'
const SHOWN_WEEKS = 8
const SHOWN_DAYS = 84

type WhenFilter = (at: number) => boolean
export type Lengths = { count: number; median: number }

export const lengthsOf = (words: number[]): Lengths => ({
  count: words.length,
  median: median(words),
})

export const emptyLists = (length: number) => Array.from({ length }, (): number[] => [])

export type Activity = ReturnType<typeof activityOf>
export type AgentActivity = Activity['agents'][number]

export function activityOf(talks: Session[], now: number) {
  const names = projectNames(talks)

  const agents = [...new Set(talks.map((session) => session.agent))].map((agent) => ({
    agent,
    ...summarize(ofAgent(talks, agent), names, now),
  }))

  return {
    agents,
    all: agents.length > 1 ? summarize(talks, names, now) : undefined,
    zone: localTimeZone(),
  }
}

const ofAgent = (talks: Session[], agent: Agent) => talks.filter((s) => s.agent === agent)

/** The last part of each path. Two folders with the same name get a number. */
function projectNames(talks: Session[]): Map<string, string> {
  const names = new Map<string, string>()
  const isFree = firstTime()

  isFree(NO_FOLDER)

  for (const { project } of talks) {
    if (typeof project !== 'string' || !project || names.has(project)) continue

    const label = basename(project.replaceAll('\\', '/')) || '/'
    let name = label

    for (let number = 2; !isFree(name); number++) name = `${label} (${number})`

    names.set(project, name)
  }

  return names
}

function summarize(talks: Session[], names: Map<string, string>, now: number) {
  const summary = new Summary(names, now)
  for (const session of talks) summary.addSession(session)
  return { ...summary.result(), stops: stopsByHour(talks, summary.isKnownTime, now) }
}

function stopsByHour(talks: Session[], isIncluded: WhenFilter, now: number): number[] {
  const stops = Array<number>(24).fill(0)

  for (const { kind, at } of measureFights(talks, now).fights) {
    if (kind === 'stopped' && isIncluded(at)) stops[new Date(at).getHours()]!++
  }

  return stops
}

type Project = { prompts: number; chats: Set<string> }

class Summary {
  private readonly names: Map<string, string>
  private readonly now: number
  private readonly today: number

  private readonly isNewPrompt = firstTime()
  private readonly isNewSkill = firstTime()
  private readonly chats = new Set<string>()
  private readonly projects = new Map<string, Project>()

  private prompts = 0
  private readonly promptsByDay = new Map<number, number>()

  /** Word counts of the prompts in each hour of the day, and in each of the last weeks. */
  private readonly hours = emptyLists(24)
  private readonly weeks = emptyLists(SHOWN_WEEKS)

  private readonly skills = new Map<string, number>()

  constructor(names: Map<string, string>, now: number) {
    this.names = names
    this.now = now
    this.today = dayNumber(now)
  }

  isKnownTime = (at: number) => at > 0 && at <= this.now

  addSession(session: Session) {
    const chat = startOf(session)!
    const project = this.projectFor(session.project)

    this.chats.add(chat)
    project.chats.add(chat)

    for (const message of humanMessages(session)) {
      if (!this.isKnownTime(message.at)) continue
      if (!this.isNewPrompt(messageKey(session.agent, message))) continue

      project.prompts++
      this.addPrompt(message.at, countWords(message.text))
    }

    for (const skill of session.skillsUsed) {
      if (this.isNewSkill(`${chat}|${skill}`)) increment(this.skills, skill)
    }
  }

  result() {
    const { today, hours } = this

    return {
      count: this.prompts,
      chats: this.chats.size,
      skills: ranked(this.skills),
      streak: streakOf(this.promptsByDay, today),
      median: median(hours.flat()),
      hours: hours.map(lengthsOf),
      daytime: lengthsOf(hours.slice(9, 18).flat()),
      night: lengthsOf(hours.slice(0, 5).flat()),
      weeks: this.weeks
        .map((words, i) => ({ first: today - 6 - i * 7, ...lengthsOf(words) }))
        .reverse(),
      projects: [...this.projects]
        .map(([name, { prompts, chats }]) => ({ name, prompts, sessions: chats.size }))
        .sort((a, b) => b.prompts - a.prompts),
    }
  }

  private projectFor(path = ''): Project {
    const name = this.names.get(path) ?? NO_FOLDER
    const project = this.projects.get(name) ?? { prompts: 0, chats: new Set() }

    this.projects.set(name, project)

    return project
  }

  private addPrompt(at: number, words: number) {
    const day = dayNumber(at)

    this.prompts++
    increment(this.promptsByDay, day)
    this.hours[new Date(at).getHours()]!.push(words)
    this.weeks[Math.floor((this.today - day) / 7)]?.push(words)
  }
}

/**
 * Days with a prompt, in a row and in total. Today does not count as
 * missed, because it is not over.
 */
function streakOf(promptsByDay: Map<number, number>, today: number) {
  const active = [...promptsByDay.keys()].sort((a, b) => a - b)
  let longest = 0
  let end = today
  let run = 0
  let last = -Infinity

  for (const day of active) {
    run = last + 1 === day ? run + 1 : 1

    if (run >= longest) {
      longest = run
      end = day
    }

    last = day
  }

  const first = active[0] ?? today
  const shownDays = Math.min(SHOWN_DAYS, today - first + 1)

  return {
    first,
    today,
    active: active.length,
    missed: today - first - active.length + Number(promptsByDay.has(today)),
    longest,
    end,
    current: last >= today - 1 ? run : 0,
    recent: Array.from(
      { length: shownDays },
      (_, i) => promptsByDay.get(today - shownDays + 1 + i) ?? 0,
    ),
  }
}
