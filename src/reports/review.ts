import { homedir } from 'node:os'
import { basename, sep } from 'node:path'
import { type HouseRules, MIN_MESSAGES, messagesFor } from '../house-rules/messages.ts'
import type { Roots } from '../logs/folders.ts'
import type { Loaded } from '../logs/load.ts'
import { type Retention, readRetention } from '../logs/retention.ts'
import { type Activity, activityOf } from '../metrics/activity.ts'
import { type Bills, billsOf } from '../metrics/bill.ts'
import { type Fights, measureFights } from '../metrics/fights.ts'
import { longest, measureReplies, medianMs, type Span } from '../metrics/replies.ts'
import { type AgentSetup, installedSkills, measureSetup } from '../metrics/setup.ts'
import { measureStyle, type Style, WORDS, type WordList } from '../metrics/style.ts'
import { AGENT_IDS, AGENTS } from '../shared/agents.ts'
import { type Count, sum, tally } from '../shared/collections.ts'
import { chooseStatus, type Status } from '../shared/labels.ts'
import { isTalk, startOf } from '../shared/sessions.ts'
import { shorten, shortenStart } from '../shared/text.ts'
import type { Agent, Moment, Session } from '../shared/types.ts'
import type { Year } from './year.ts'

/** With fewer values than this, the page shows each value and no median. */
const MIN_FOR_MEDIAN = 5
const MAX_QUOTE = 220

export type Times = { count: number; median?: number; values?: number[] }

/** Something that was said, and the reply if there was one. */
export type Exchange = {
  agent: Agent
  project: string

  /** The command that opens the chat. */
  open: string
  saidAt: number
  said: string
  repliedAt?: number
  reply?: string
}

export type Review = {
  agent: Agent
  canSuggestRules: boolean
  conversations: number
  since: number
  until: number
  you: Times
  agentTimes: Times
  silence?: Exchange
  unanswered: Exchange[]
  fights: {
    stopped: number
    refused: number
    plans: number
    tools: Count[]
    worst?: { project: string; count: number; open: string }
  }
  forgot: { total: number; asked: number; most: number }
  walkedOut: Exchange[]
  style: {
    messages: number
    hours: number[]
    repeated: { text: string; count: number }[]
    counts: Record<WordList, number>
    words: Record<WordList, readonly string[]>
  }
  setup?: {
    since: number
    installed: number
    notSeen: string[]
    recent: number
    instructions?: number
  }
  status: Status
}

/**
 * One review for each agent, with the busiest agent first. `rules` and `friend` exist
 * only when the person asked for them.
 */
export type Report = {
  reviews: Review[]
  activity?: Activity
  bill?: Bills
  year?: Year
  demo?: boolean
  rules?: HouseRules
  friend?: string
  retention: Retention
  coverage: {
    files: number
    failed: number
    badLines: number
    skipped: number
    automatic: number
    folders: string[]
  }
}

export async function reportOf(
  { sessions, failed }: Loaded,
  roots: Roots,
  now: number,
): Promise<Report> {
  const setup = measureSetup(sessions, await installedSkills(roots))
  const talks = sessions.filter(isTalk)

  const reviewFor = (agent: Agent) =>
    reviewOf(
      agent,
      talks.filter((session) => session.agent === agent),
      setup[agent],
      now,
    )

  return {
    bill: billsOf(sessions, now),
    activity: activityOf(
      talks.map((session) => withTypedSkills(session, setup[session.agent])),
      now,
    ),
    reviews: AGENT_IDS.filter((agent) => talks.some((session) => session.agent === agent))
      .map(reviewFor)
      .sort((a, b) => b.conversations - a.conversations),
    retention: await readRetention(roots),
    coverage: {
      files: sessions.length + failed.length,
      failed: failed.length,
      badLines: sum(sessions.map((session) => session.badLines)),
      skipped: sessions.filter((session) => session.unreadable).length,
      automatic: sessions.filter((session) => session.kind !== 'main').length,
      folders: Object.values(roots).map(withoutHome),
    },
  }
}

/**
 * Adds the skills that a person started with a slash. Built-in commands
 * such as /clear are not skills.
 */
function withTypedSkills(session: Session, setup: AgentSetup): Session {
  const { commands } = session
  if (!commands) return session

  const typed = setup.used.map((skill) => skill.name).filter((name) => commands.has(name))

  return { ...session, skillsUsed: new Set([...session.skillsUsed, ...typed]) }
}

/** People share pictures of the page, so a path does not show the name of the account. */
const withoutHome = (folder: string) =>
  folder.startsWith(homedir() + sep) ? `~${folder.slice(homedir().length)}` : folder

function reviewOf(agent: Agent, talks: Session[], setup: AgentSetup, now: number): Review {
  const chats = new Map(talks.map((session) => [session.events[0]!.ref.file, session]))
  const conversations = new Set(talks.map(startOf)).size
  const replies = measureReplies(talks, now)
  const style = measureStyle(talks)
  const measured = measureFights(talks, now)
  const you = timesOf(replies.yours)
  const longestWait = longest(replies.yours)

  const counts = {
    nice: style.words.nice.length,
    swear: style.words.swear.length,
    confused: style.words.confused.length,
  }

  const exchanges = (moments: Moment[]) =>
    moments.map((moment) => exchangeAt(chats, moment)).filter((e) => e !== undefined)

  return {
    agent,
    canSuggestRules: !!AGENTS[agent].rulesFile && messagesFor(talks, agent).length >= MIN_MESSAGES,
    conversations,
    since: talks.map((s) => s.events[0]!.at).reduce((a, b) => Math.min(a, b)),
    until: talks.map((s) => s.events.at(-1)!.at).reduce((a, b) => Math.max(a, b)),
    you,
    agentTimes: timesOf(replies.agents),
    silence: longestWait && exchangeAt(chats, longestWait),
    unanswered: exchanges(replies.leftOnRead),
    fights: fightsOf(measured, chats),
    forgot: {
      total: measured.forgot.length,
      asked: measured.forgot.filter((summary) => summary.manual).length,
      most: tally(measured.forgot.map((summary) => summary.ref.file))[0]?.count ?? 0,
    },
    walkedOut: exchanges(measured.walkedOut),
    style: {
      messages: style.messages,
      hours: style.hours,
      repeated: style.repeated.slice(0, 5),
      counts,
      words: WORDS,
    },
    setup: AGENTS[agent].logsSkills ? skillsOf(setup) : undefined,
    status: chooseStatus({
      messages: style.messages,
      replies: you.count,
      medianReplyMs: you.median,
      conversations,
      finished: Math.max(1, replies.finishedSessions),
      nice: counts.nice,
      swears: counts.swear,
      confused: counts.confused,
      late: sum(style.hours.slice(0, 5)),
      leftOnRead: replies.leftOnRead.length,
      fights: measured.fights.filter((fight) => fight.kind !== 'plan').length,
      topRepeat: style.repeated[0]?.count ?? 0,
      words: typicalLength(style),
    }),
  }
}

const timesOf = (spans: Span[]): Times =>
  spans.length < MIN_FOR_MEDIAN
    ? { count: spans.length, values: spans.map((span) => span.ms) }
    : { count: spans.length, median: medianMs(spans) }

/** A whole number of words, so with an even count it is the higher one of the two in the middle. */
const typicalLength = ({ lengths }: Style) =>
  lengths.toSorted((a, b) => a - b)[Math.floor(lengths.length / 2)]

const skillsOf = ({ since, used, notSeen, recent, largestInstructions }: AgentSetup) =>
  since === undefined
    ? undefined
    : {
        since,
        installed: used.length + notSeen.length + recent.length,
        notSeen: notSeen.map((skill) => skill.name).sort(),
        recent: recent.length,
        instructions: largestInstructions,
      }

function fightsOf({ fights }: Fights, chats: Map<string, Session>): Review['fights'] {
  const ofKind = (kind: string) => fights.filter((fight) => fight.kind === kind)

  // A plan that you sent back is work, not a fight.
  const conflicts = fights.filter((fight) => fight.kind !== 'plan')
  const [worst] = tally(conflicts.map((fight) => fight.ref.file))
  const worstChat = worst && chats.get(worst.name)

  return {
    stopped: ofKind('stopped').length,
    refused: ofKind('refused').length,
    plans: ofKind('plan').length,
    tools: tally(ofKind('refused').map((fight) => actionOf(fight.tool))).slice(0, 4),
    worst:
      worstChat && worst.count > 1 ? { ...chatLink(worstChat), count: worst.count } : undefined,
  }
}

const TOOLS_BY_ACTION = {
  'run a command': ['Bash', 'bash', 'run_shell_command', 'run_terminal_command'],
  'change a file': ['edit', 'replace', 'Edit', 'MultiEdit'],
  'write a file': ['write', 'write_file', 'create', 'Write'],
  'change a notebook': ['NotebookEdit'],
  'read a file': ['Read'],
  'open a web page': ['WebFetch'],
  'search the web': ['WebSearch'],
  'start a subagent': ['Agent', 'Task'],
  'use a skill': ['Skill'],
}

const ACTIONS = new Map(
  Object.entries(TOOLS_BY_ACTION).flatMap(([action, tools]) =>
    tools.map((tool) => [tool, action] as const),
  ),
)

/** Names of connected tools can contain a company name, so the page does not show them. */
const actionOf = (tool: string) =>
  ACTIONS.get(tool) ?? (tool.startsWith('mcp__') ? 'use a connected tool' : 'use a tool')

function chatLink({ id, agent, project }: Session) {
  // The person can paste this in a shell. Only a plain session id belongs in the command.
  const isPlainId = typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(id)
  return {
    project: typeof project === 'string' ? basename(project) : '',
    open: isPlainId ? AGENTS[agent].resume + id : '',
  }
}

/**
 * The words at a moment: a reply with what came before it, a question, or
 * the message that somebody stopped.
 */
function exchangeAt(chats: Map<string, Session>, { ref }: Moment): Exchange | undefined {
  const session = chats.get(ref.file)
  if (!session) return

  const { events } = session

  const index = events.findIndex(
    ({ type, ref: { line } }) =>
      line === ref.line && ['human', 'turn_end', 'turn_stop'].includes(type),
  )

  const event = events[index]
  const base = { agent: session.agent, ...chatLink(session) }

  if (event?.type === 'turn_end') return { ...base, saidAt: event.at, said: lastWords(event) }

  const before = events.slice(0, index)

  if (event?.type === 'turn_stop') {
    const asked = before.findLast((e) => e.type === 'human')
    return { ...base, saidAt: event.at, said: asked ? firstWords(asked) : '' }
  }

  const answer = before.findLast((e) => e.type === 'turn_end')
  if (event?.type !== 'human' || !answer) return

  return {
    ...base,
    saidAt: answer.at,
    said: lastWords(answer),
    repliedAt: event.at,
    reply: firstWords(event),
  }
}

const withoutMarkdown = (text: string) =>
  text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|`+|^#+ /gm, '')

const firstWords = ({ text }: { text: string }) => shorten(withoutMarkdown(text), MAX_QUOTE)

const lastWords = ({ lastText }: { lastText: string }) =>
  shortenStart(withoutMarkdown(lastText), MAX_QUOTE)
