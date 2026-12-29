import type { Bill, Bills } from '../metrics/bill.ts'
import { AGENTS } from '../shared/agents.ts'
import { sum } from '../shared/collections.ts'
import type { Type } from '../shared/labels.ts'
import { MONTHS } from '../shared/time.ts'
import type { Agent } from '../shared/types.ts'
import type { Review } from './review.ts'
import type { Stretch, Year } from './year.ts'

/**
 * The only facts that can reach a card, a share link, the loading lines, or the skill.
 * None contains text from a conversation.
 */
export type CardFacts = {
  agent: Agent
  conversations: number
  type: Type
  yourReply?: number
  agentReply?: number
  silence?: number
  fights: number

  /** Missing when the agent's log does not show it. */
  forgot?: number
  leftOnRead: number
}

export function cardFacts(review: Review): CardFacts {
  const { agent, silence, fights } = review

  return {
    agent,
    conversations: review.conversations,
    type: review.status.type,
    yourReply: review.you.median,
    agentReply: review.agentTimes.median,
    silence: silence?.repliedAt ? silence.repliedAt - silence.saidAt : undefined,
    fights: fights.stopped + fights.refused,
    forgot: AGENTS[agent].logsForgetting ? review.forgot.total : undefined,
    leftOnRead: review.unanswered.length,
  }
}

const SHARED_FROM_YEAR = [
  'year',
  'length',
  'today',
  'prompts',
  'words',
  'chats',
  'days',
  'main',
  'active',
  'streak',
  'gap',
  'busiest',
  'hours',
  'agents',
  'eras',
] as const

/**
 * The only facts about a year that can reach a video or a picture. They are
 * counts, days, and names of agents.
 */
export type YearFacts = Pick<Year, (typeof SHARED_FROM_YEAR)[number]> & {
  late: number
  checked: number
  nice: number
  swear: number
  type: Type
}

function pick<T, Key extends keyof T>(source: T, keys: readonly Key[]): Pick<T, Key> {
  return Object.fromEntries(keys.map((key) => [key, source[key]])) as Pick<T, Key>
}

export const yearFacts = (year: Year): YearFacts => ({
  ...pick(year, SHARED_FROM_YEAR),
  ...pick(year.said, ['checked', 'nice', 'swear']),
  late: year.late.prompts,
  type: year.label.type,
})

/** The same facts for other programs: with dates, and without the picture of each day. */
export function yearNumbers(year: Year) {
  const facts = yearFacts(year)
  const dateOf = (day: number) =>
    new Date(Date.UTC(facts.year, 0, 1 + day)).toISOString().slice(0, 10)
  const datesOf = ({ days, from, to }: Stretch) => ({ days, from: dateOf(from), to: dateOf(to) })

  return {
    year: facts.year,
    until: dateOf(facts.today),
    messages: facts.prompts,
    words: facts.words,
    chats: facts.chats,
    activeDays: facts.active,
    longestStreak: datesOf(facts.streak),
    longestBreak: facts.gap && datesOf(facts.gap),
    busiestDay: { date: dateOf(facts.busiest.day), messages: facts.busiest.prompts },
    messagesByHour: facts.hours,
    afterMidnight: facts.late,
    agents: facts.agents.map(({ agent, prompts }) => ({ agent, messages: prompts })),
    mainAgent: facts.eras.map(({ agent, from, to }) => ({
      agent,
      from: MONTHS[from],
      to: MONTHS[to],
    })),
    checkedForWords: facts.checked,
    withPleaseOrThanks: facts.nice,
    withSwearing: facts.swear,
    type: facts.type,
  }
}

/**
 * The only facts about the bill that can reach a picture or another program. They are counts, and
 * never the name of a project, a model or an MCP server.
 */
export type BillFacts = ReturnType<typeof billFacts>

export function billFacts({ all, agents }: Bills) {
  const { since, until, total, subagents, crew, tools, servers } = all

  return {
    since,
    until,
    usd: total.usd,
    tokens: total.tokens,
    cached: total.cached,
    /** The part of the tokens that has a known price. */
    priced: total.priced,
    subagents: crew.subagents,
    subagentUsd: subagents.usd,
    atOnce: crew.peak,
    toolRequests: tools,
    mcpServers: servers.length,
    mcpRequests: sum(servers.map(({ count }) => count)),
    agents: Object.entries(agents).map(([agent, bill]: [string, Bill]) => ({
      agent: agent as Agent,
      since: bill.since,
      until: bill.until,
      ...pick(bill.total, ['usd', 'tokens', 'priced']),
    })),
  }
}

/** The same facts for other programs: with dates, and with whole cents. */
export function billNumbers(bills: Bills) {
  const { since, until, priced, ...facts } = billFacts(bills)
  const cents = (usd: number) => Math.round(usd * 100) / 100
  const dateOf = (at: number) => new Date(at).toISOString().slice(0, 10)

  return {
    from: dateOf(since),
    until: dateOf(until),
    ...facts,
    usd: cents(facts.usd),
    unpriced: facts.tokens - priced,
    subagentUsd: cents(facts.subagentUsd),
    agents: facts.agents.map(({ since, until, usd, priced, ...agent }) => ({
      ...agent,
      unpriced: agent.tokens - priced,
      from: dateOf(since),
      until: dateOf(until),
      usd: cents(usd),
    })),
    pricesFrom: bills.rates,
  }
}
