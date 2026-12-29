import { AGENT_IDS, AGENTS, type Agent } from '../shared/agents.ts'
import { type Count, firstTime, increment, ranked, sum } from '../shared/collections.ts'
import { startOf } from '../shared/sessions.ts'
import { DAY_MS } from '../shared/time.ts'
import type { Session, Usage } from '../shared/types.ts'
import { estimate, RATES_FROM } from './pricing.ts'

const YEAR_MS = 365 * DAY_MS

/**
 * An agent works from one saved step to the next one. A longer pause
 * than this does not count as work.
 */
const LONGEST_STEP = 5 * 60_000

/** An answer that reads more than this is expensive, however short the question is. */
export const LONG_CONTEXT = 200_000
const SHOWN_CHATS = 5

/**
 * `priced` is the part of the tokens that has a known price. `cached` is the
 * part that the agent had read before.
 */
export type Cost = { tokens: number; cached: number; priced: number; usd: number }
export type NamedCost = Cost & { name: string }
export type CostlyChat = Cost & { agent: Agent; project: string; open: string; at: number }

export type Bill = {
  since: number
  until: number
  total: Cost

  /** The part of the total that subagents used. */
  subagents: Cost

  /** The part of the total that went to answers with a long context. */
  long: Cost
  models: NamedCost[]
  projects: NamedCost[]

  /** Every month from the first to the last one, as "2026-07". */
  months: NamedCost[]
  chats: CostlyChat[]
  crew: {
    subagents: number

    /** The number of chats that started at least one, and the most in one chat. */
    chats: number
    mostInChat: number

    /** The most agents that worked at the same moment. */
    peak: number
    peakAt: number

    /**
     * The working time of all agents together, and the time in which at least one of them worked.
     */
    workMs: number
    clockMs: number
  }
  tools: number
  servers: Count[]

  /**
   * MCP servers that were connected in saved chats, and that nobody called.
   * The count is the number of chats.
   */
  idle: Count[]
}

export type Bills = { all: Bill; agents: Partial<Record<Agent, Bill>>; rates: string }

/**
 * What all agents used in the last year, with their subagents. It is
 * undefined when no log has any use.
 */
export function billsOf(sessions: Session[], now: number): Bills | undefined {
  const all = billOf(sessions, now)
  if (!all) return

  const agents = AGENT_IDS.flatMap((agent) => {
    const bill = billOf(
      sessions.filter((session) => session.agent === agent),
      now,
    )

    return bill ? [[agent, bill] as const] : []
  })

  return { all, agents: Object.fromEntries(agents), rates: RATES_FROM }
}

function billOf(sessions: Session[], now: number): Bill | undefined {
  const isIncluded = (at: number) => at > now - YEAR_MS && at <= now
  const sums = new Sums(sessions)

  for (const { session, usage } of answersIn(sessions, isIncluded)) sums.add(session, usage)

  const recent = sessions.filter((session) => timesOf(session).some(isIncluded))
  const { tools, servers, idle } = toolsOf(recent)
  if (!sums.total.tokens && !tools) return

  const times = recent.flatMap(timesOf).filter(isIncluded)

  return {
    since: times.reduce((a, b) => Math.min(a, b)),
    until: times.reduce((a, b) => Math.max(a, b)),
    ...sums.result(),
    crew: crewOf(recent, isIncluded),
    tools,
    servers,
    idle,
  }
}

/** Some logs have the tokens of an answer, but not what the agent did. */
const timesOf = ({ events, usage = [] }: Session) => [...events, ...usage].map(({ at }) => at)

/** The cost of the answers in a time, or undefined when no log has any. */
export function priceOf(sessions: Session[], isIncluded: (at: number) => boolean) {
  const price = { ...nothing(), since: Infinity }

  for (const { usage } of answersIn(sessions, isIncluded)) {
    charge(price, usage)
    price.since = Math.min(price.since, usage.at)
  }

  return price.tokens ? price : undefined
}

/** Every answer of a model once, also when a copied chat has it again. */
function* answersIn(sessions: Session[], isIncluded: (at: number) => boolean) {
  const isNew = firstTime()

  for (const session of sessions) {
    for (const usage of session.usage ?? []) {
      const place = placeOf(usage, session)
      if (!isIncluded(usage.at) || !isNew(`${session.agent}|${place}|${usage.id}`)) continue

      yield { session, usage }
    }
  }
}

/**
 * Some ids are only a place, a time, or a short number. Another chat can have the same
 * one, so they need the id of their chat.
 */
const placeOf = ({ id }: { id: string }, session: Session) =>
  /[a-z\d]{12}/i.test(id) && !/^(line|at):/.test(id) ? '' : session.id

const nothing = (): Cost => ({ tokens: 0, cached: 0, priced: 0, usd: 0 })

function charge(cost: Cost, usage: Usage) {
  const { total, priced, usd } = estimate(usage)
  cost.tokens += total
  cost.cached += usage.read
  cost.priced += priced
  cost.usd += usd
}

const isExpensiveFirst = (a: Cost, b: Cost) => b.usd - a.usd || b.tokens - a.tokens

const contextOf = ({ input, read, write5 = 0, write60 = 0, unpriced = 0 }: Usage) =>
  input + read + write5 + write60 + unpriced

const NO_FOLDER = 'No folder recorded'

const nameOfFolder = (project: unknown) =>
  (typeof project === 'string' && project.split(/[/\\]/).findLast(Boolean)) || NO_FOLDER

function monthOf(at: number): string {
  const date = new Date(at)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

class Sums {
  readonly total = nothing()
  private readonly subagents = nothing()
  private readonly long = nothing()
  private readonly models = new Map<string, Cost>()
  private readonly projects = new Map<string, Cost>()
  private readonly months = new Map<string, Cost>()
  private readonly chats = new Map<Session, Cost>()
  private readonly rootOf: (session: Session) => Session

  constructor(sessions: Session[]) {
    this.rootOf = rootFinder(sessions)
  }

  add(session: Session, usage: Usage) {
    const root = this.rootOf(session)

    const costs = [
      this.total,
      costIn(this.models, usage.model?.replace(/-\d{8}$/, '') || 'Model not recorded'),
      costIn(this.projects, nameOfFolder(root.project ?? session.project)),
      costIn(this.months, monthOf(usage.at)),
      costIn(this.chats, root),
    ]

    if (isSubagent(session)) costs.push(this.subagents)
    if (contextOf(usage) > LONG_CONTEXT) costs.push(this.long)
    for (const cost of costs) charge(cost, usage)
  }

  result() {
    const { total, subagents, long } = this

    return {
      total,
      subagents,
      long,
      models: named(this.models).sort(isExpensiveFirst),
      projects: named(this.projects).sort(isExpensiveFirst),
      months: everyMonth(this.months),
      chats: [...this.chats]
        .filter(([{ kind }]) => kind === 'main')
        .sort(([, a], [, b]) => isExpensiveFirst(a, b))
        .slice(0, SHOWN_CHATS)
        .map(([session, cost]) => ({ ...cost, ...linkTo(session) })),
    }
  }
}

function costIn<Key>(costs: Map<Key, Cost>, key: Key): Cost {
  const cost = costs.get(key) ?? nothing()
  costs.set(key, cost)
  return cost
}

const named = (costs: Map<string, Cost>): NamedCost[] =>
  [...costs].map(([name, cost]) => ({ name, ...cost }))

/** A month without any use is a gap, and a chart must show it. */
function everyMonth(costs: Map<string, Cost>): NamedCost[] {
  const names = [...costs.keys()].sort()
  const months: NamedCost[] = []

  if (!names.length) return months

  const date = new Date(`${names[0]}-15T12:00`)

  for (let name = names[0]!; name <= names.at(-1)!; name = monthOf(+date)) {
    months.push({ name, ...(costs.get(name) ?? nothing()) })
    date.setMonth(date.getMonth() + 1)
  }

  return months
}

function linkTo({ id, agent, project, events }: Session) {
  // The person can paste this in a shell. Only a plain session id belongs in the command.
  const isPlainId = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(id)

  return {
    agent,
    project: nameOfFolder(project),
    open: isPlainId ? AGENTS[agent].resume + id : '',
    at: events[0]?.at ?? 0,
  }
}

const isSubagent = ({ kind, isHelper }: Session) => kind === 'subagent' && !isHelper

/** The chat that a subagent works for. Subagents can start subagents. */
function rootFinder(sessions: Session[]) {
  const byId = new Map(sessions.map((session) => [`${session.agent}|${session.id}`, session]))

  return (session: Session): Session => {
    const seen = new Set<Session>()
    let root = session

    while (root.parent && !seen.has(root)) {
      seen.add(root)

      const parent = byId.get(`${root.agent}|${root.parent}`)
      if (!parent) break

      root = parent
    }

    return root
  }
}

function toolsOf(sessions: Session[]) {
  const calls = callsIn(sessions)
  const used = new Map<string, number>()

  for (const { server } of calls) if (server) increment(used, server)

  const connected = new Map<string, number>()

  for (const { kind, servers = [] } of sessions) {
    if (kind === 'main') for (const server of servers) increment(connected, server)
  }

  return {
    tools: calls.length,
    servers: ranked(used),
    idle: ranked(connected).filter(({ name }) => !used.has(name)),
  }
}

/** Every request once, also when a copied chat has it again. */
function callsIn(sessions: Session[]) {
  const isNew = firstTime()

  return sessions.flatMap((session) =>
    (session.calls ?? []).filter((call) =>
      isNew(`${session.agent}|${placeOf(call, session)}|${call.id}`),
    ),
  )
}

type Span = { from: number; to: number }

function crewOf(sessions: Session[], isIncluded: (at: number) => boolean): Bill['crew'] {
  const rootOf = rootFinder(sessions)
  const isNewAgent = firstTime()
  const perChat = new Map<string, number>()

  for (const session of sessions) {
    // A copied chat can have a copy of its subagents.
    if (!isSubagent(session) || !isNewAgent(`${session.agent}|${session.id}`)) continue

    const root = rootOf(session)

    // The log of the chat can be gone, and then only its id is left.
    increment(perChat, `${root.agent}|${root.parent ?? root.id}`)
  }

  const isNewSpan = firstTime()

  const spans = sessions
    .filter((session) => !session.isHelper)
    .flatMap((session) => {
      const chat = startOf(session) ?? `${session.agent}|${session.id}`

      // A copied chat has the same steps as the first one, but only one agent worked.
      return workOf(session, isIncluded).filter(({ from, to }) =>
        isNewSpan(`${chat}|${from}|${to}`),
      )
    })

  const counts = [...perChat.values()]

  return {
    subagents: sum(counts),
    chats: counts.length,
    mostInChat: counts.reduce((a, b) => Math.max(a, b), 0),
    ...overlapOf(spans),
  }
}

/**
 * The times in which one agent worked. Between the end of an answer and the next message, it waits.
 */
function workOf({ events, usage = [] }: Session, isIncluded: (at: number) => boolean): Span[] {
  const steps = [
    ...events.map(({ at, type }) => ({ at, isEnd: type === 'turn_end' || type === 'turn_stop' })),
    ...usage.map(({ at }) => ({ at, isEnd: false })),
  ]
    .filter(({ at }) => isIncluded(at))
    .sort((a, b) => a.at - b.at || Number(a.isEnd) - Number(b.isEnd))

  return steps.flatMap(({ at, isEnd }, i) => {
    const next = steps[i + 1]
    const isWork = !isEnd && next && next.at > at && next.at - at <= LONGEST_STEP
    return isWork ? [{ from: at, to: next.at }] : []
  })
}

function overlapOf(spans: Span[]) {
  const changes = spans
    .flatMap(({ from, to }) => [
      { at: from, by: 1 },
      { at: to, by: -1 },
    ])
    // At the same moment, one agent stops before another one starts.
    .sort((a, b) => a.at - b.at || a.by - b.by)

  const result = { peak: 0, peakAt: 0, workMs: 0, clockMs: 0 }
  let working = 0
  let last = 0

  for (const { at, by } of changes) {
    result.workMs += working * (at - last)

    if (working) result.clockMs += at - last

    last = at
    working += by

    if (working > result.peak) Object.assign(result, { peak: working, peakAt: at })
  }

  return result
}
