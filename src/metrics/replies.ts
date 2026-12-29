import { firstTime, median } from '../shared/collections.ts'
import { continuedChats, isTalk, messageKey, startOf } from '../shared/sessions.ts'
import { DAY_MS } from '../shared/time.ts'
import type { Agent, Event, HumanEvent, Moment, Session } from '../shared/types.ts'

/** Faster than a person can read and answer: the app sent a message that was waiting. */
const MIN_REPLY_MS = 1000

export type Span = Moment & { ms: number; agent: Agent }

export type Replies = {
  yours: Span[]
  agents: Span[]

  /** Used only to check turn ends. A run can include time when the agent waits for the person. */
  runs: Span[]
  leftOnRead: (Moment & { agent: Agent })[]
  finishedSessions: number
}

/** The last message of a chat that went quiet. */
type Ending = Moment & { agent: Agent; isQuestion: boolean; isAnswered: boolean }

/**
 * Some questions have a sentence after them: "Want me to push? The branch is ready."
 * Only words that ask the person for something count there. A dot
 * inside a name does not end a sentence.
 */
const ASKS =
  /(?:^|\n|[.!?:;,\u2013\u2014-][\s*_]{1,5})[\s*_>\d.)-]{0,12}(?:do you want|want me|would you (?:like|prefer|rather)|should (?:i|we)\b|shall (?:i|we)\b|can you|could you|which (?:one|option|approach|of)|which [\w ]{1,40} (?:would|do|should) (?:you|i|we)\b|how would you like|what would you like|ready (?:to|for me))(?:[^.!?\n]|\.(?=[\w/]))*\?/i

/** The options of a question, or one line that recommends one of them. */
const OPTION = /^\s*(?:[-*\u2022]|\(?(?:\d{1,2}|[a-z])[.)])\s+\S/i
const ADVICE = /^[\s*_]*(?:my recommendation|i(?:'d| would)? recommend|recommended|note)\b/i

export function asksSomething(text: string): boolean {
  if (endsWithQuestion(text)) return true

  const withoutCode = text.replace(/```[\s\S]*?(```|$)/g, ' ').trim()
  const lastParagraph = withoutCode.split(/\n\s*\n/).at(-1)!

  return ASKS.test(lastParagraph) || offersOptions(withoutCode)
}

/** Only the end is searched, because a very long row of marks makes this pattern slow. */
const endsWithQuestion = (text: string) => /[?？][\s*_`"')\]]*$/.test(text.trimEnd().slice(-100))

/** True for a question that is followed only by at least two answers to choose from. */
function offersOptions(text: string): boolean {
  const lines = text.split('\n').filter((line) => line.trim())
  if (ADVICE.test(lines.at(-1) ?? '')) lines.pop()

  const question = lines.findLastIndex((line) => !OPTION.test(line))
  const options = lines.length - 1 - question

  return question >= 0 && options >= 2 && endsWithQuestion(lines[question]!)
}

/** `now` decides if a question has waited for 24 hours. */
export function measureReplies(sessions: Session[], now: number): Replies {
  const replies: Replies = {
    yours: [],
    agents: [],
    runs: [],
    leftOnRead: [],
    finishedSessions: 0,
  }

  const talks = sessions.filter(isTalk)

  // A resumed or forked session can repeat earlier records in a new file.
  const isNew = firstTime()
  const endings = new Map<string, Ending>()
  const continued = continuedChats(sessions)

  for (const session of talks) {
    const chat = new ChatReplies(session.agent, { replies, endings, isNew })
    for (const event of session.events) chat.add(event)
    chat.finish(continued.has(`${session.agent}|${session.id}`))
  }

  const finished = talks.filter((s) => s.events.some((event) => event.type === 'turn_end'))
  replies.finishedSessions = new Set(finished.map(startOf)).size

  for (const { at, ref, agent, isQuestion, isAnswered } of endings.values()) {
    if (isQuestion && !isAnswered && now - at >= DAY_MS) replies.leftOnRead.push({ at, ref, agent })
  }

  return replies
}

type Shared = {
  replies: Replies
  endings: Map<string, Ending>
  isNew: (key: string) => boolean
}

class ChatReplies {
  private readonly agent: Agent
  private readonly shared: Shared

  /** Set only while the agent has finished and nothing else has happened since. */
  private end: (Moment & { text: string; isRestarted?: boolean }) | undefined

  /** The message that the agent works on. */
  private asked: { at: number; key: string; isAnswered: boolean } | undefined

  constructor(agent: Agent, shared: Shared) {
    this.agent = agent
    this.shared = shared
  }

  add(event: Event) {
    switch (event.type) {
      case 'human':
        return this.addMessage(event)
      case 'agent':
        this.end = undefined
        return this.addFirstSign(event)
      case 'auto':
        return this.closeRun()
      case 'turn_start':
        if (!this.end) return

        this.closeRun()
        this.end.isRestarted = true

        return
      case 'turn_end':
        this.end = { at: event.at, ref: event.ref, text: event.lastText }
        return
      case 'turn_stop':
        this.closeRun()
        this.end = undefined
        this.asked = undefined
    }
  }

  finish(isContinued: boolean) {
    this.closeRun()

    const { end, agent, shared } = this
    if (!end || end.isRestarted) return

    const key = this.endKey()
    if (shared.endings.has(key)) return

    const isQuestion = asksSomething(end.text)
    shared.endings.set(key, { ...end, agent, isQuestion, isAnswered: isContinued })
  }

  private addMessage(message: HumanEvent) {
    const key = messageKey(this.agent, message)

    if (this.end) this.addYourReply(message, key)

    // A queued message does not start a turn. Any other message does, even
    // if the last turn never finished.
    if (!this.end && message.queued) return

    this.closeRun()
    this.asked = message.queued ? undefined : { at: message.at, key, isAnswered: false }
    this.end = undefined
  }

  private addYourReply({ at, ref, queued }: HumanEvent, key: string) {
    const { agent, shared } = this
    const end = this.end!

    shared.endings.set(this.endKey(), { ...end, agent, isQuestion: false, isAnswered: true })

    const ms = at - end.at
    if (queued || ms < MIN_REPLY_MS || !shared.isNew(`you|${key}`)) return

    shared.replies.yours.push({ ms, at, ref, agent })
  }

  private addFirstSign({ at, ref }: Moment) {
    const { asked, agent, shared } = this
    if (!asked || asked.isAnswered) return

    asked.isAnswered = true

    if (at < asked.at || !shared.isNew(`agent|${asked.key}`)) return

    shared.replies.agents.push({ ms: at - asked.at, at, ref, agent })
  }

  private closeRun() {
    const { asked, end, agent, shared } = this

    if (end && asked && shared.isNew(`run|${asked.key}`)) {
      shared.replies.runs.push({ ms: end.at - asked.at, at: asked.at, ref: end.ref, agent })
    }

    if (end) this.asked = undefined
  }

  private endKey() {
    const { at, text } = this.end!
    return `${this.agent}|${at}|${text.slice(-200)}`
  }
}

export const medianMs = (spans: Span[]) =>
  spans.length ? median(spans.map((span) => span.ms)) : undefined

export const longest = (spans: Span[]): Span | undefined =>
  spans.length ? spans.reduce((a, b) => (b.ms > a.ms ? b : a)) : undefined
