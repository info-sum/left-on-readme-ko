import { createHash } from 'node:crypto'
import { emptyLists, type Lengths, lengthsOf } from '../metrics/activity.ts'
import { KNOWN_RULES, requestsIn } from '../metrics/requests.ts'
import { countWords, MAX_WORD_COUNT_LENGTH } from '../metrics/style.ts'
import { AGENTS } from '../shared/agents.ts'
import { firstTime } from '../shared/collections.ts'
import { isReadable } from '../shared/sessions.ts'
import { localTimeZone } from '../shared/time.ts'
import type { Event, HumanEvent, Moment, Session } from '../shared/types.ts'
import { type Chat, cueOf, excerpt, newestFirst, type Pair, replay } from './mirror-replay.ts'

const SHOWN_WEEKS = 8
const MAX_FOLLOWUPS = 500

type Sample = { at: number; agent: string; text: string; after: boolean }
type Followup = { at: number; agent: string; task: string; reply: string }
type Answer = { at: number; text: string }

export type Mirror = ReturnType<typeof mirrorOf>

export function mirrorOf(sessions: Session[], now: number) {
  const totals = new MirrorTotals(now)

  for (const session of sessions) {
    if (!isReadable(session) || session.forkedFrom) continue
    if (typeof session.id !== 'string' || !session.id) continue

    const reader = new ChatReader(session, totals)
    for (const event of session.events) reader.add(event)
  }

  return totals.result()
}

class MirrorTotals {
  readonly now: number
  readonly isNew = firstTime()
  readonly chats = new Map<string, Chat>()
  readonly stops = Array<number>(24).fill(0)
  readonly followups: Followup[] = []

  private readonly today: number

  /** The first moment of each of the last weeks, with the newest week first. */
  private readonly weekStarts: number[]
  private first: number
  private last = 0
  private count = 0
  private readonly hours = emptyLists(24)
  private readonly weeks = emptyLists(SHOWN_WEEKS)
  private readonly agents = new Map<string, number[]>()

  /** For each request, the last example from each chat. */
  private readonly requests = new Map<string, Map<string, Sample>>()

  constructor(now: number) {
    const date = new Date(now)
    const startOfDay = (daysAgo: number) =>
      new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysAgo).getTime()

    this.now = now
    this.first = now
    this.today = startOfDay(0)
    this.weekStarts = Array.from({ length: SHOWN_WEEKS }, (_, i) => startOfDay(6 + i * 7))
  }

  addMessage(at: number, agent: string, words: number) {
    this.count++
    this.first = Math.min(this.first, at)
    this.last = Math.max(this.last, at)
    this.hours[new Date(at).getHours()]!.push(words)
    this.weeks[this.weekStarts.findIndex((start) => at >= start)]?.push(words)

    const lengths = this.agents.get(agent) ?? []
    this.agents.set(agent, lengths)
    lengths.push(words)
  }

  addRequest(request: string, chat: string, sample: Sample) {
    const samples = this.requests.get(request) ?? new Map<string, Sample>()
    this.requests.set(request, samples)
    if ((samples.get(chat)?.at ?? 0) < sample.at) samples.set(chat, sample)
  }

  result() {
    const { hours } = this

    return {
      first: this.first,
      last: this.last,
      now: this.now,
      count: this.count,
      chats: this.chats.size,
      zone: localTimeZone(),
      hours: hours.map(lengthsOf),
      stops: this.stops,
      day: lengthsOf(hours.slice(9, 18).flat()),
      night: lengthsOf(hours.slice(0, 5).flat()),
      weeks: this.weeks.map((words, i) => ({ start: this.weekStarts[i]!, ...lengthsOf(words) })),
      agents: [...this.agents]
        .map(([name, words]): Lengths & { name: string } => ({ name, ...lengthsOf(words) }))
        .sort((a, b) => b.count - a.count),
      habits: this.habits(),
      followups: this.followups.sort(newestFirst).slice(0, MAX_FOLLOWUPS),
      replay: replay([...this.chats.values()]),
    }
  }

  /** Requests from two chats or more. */
  private habits() {
    const [thisWeek, lastWeek] = this.weekStarts as [number, number]

    return [...this.requests]
      .filter(([, samples]) => samples.size >= 2)
      .map(([rule, byChat]) => {
        const samples = [...byChat.values()].sort(newestFirst)

        return {
          id: createHash('sha256').update(rule).digest('hex'),
          rule,
          suggested: KNOWN_RULES.has(rule),
          count: samples.length,
          after: samples.filter((sample) => sample.after).length,
          today: samples.filter(({ at }) => at >= this.today).length,
          recent: samples.filter(({ at }) => at >= thisWeek).length,
          prior: samples.filter(({ at }) => at < thisWeek && at >= lastWeek).length,
          examples: samples.slice(0, 5),
        }
      })
      .sort((a, b) => b.today - a.today || b.recent - a.recent || b.count - a.count)
  }
}

/** Text that the app wrote, or that is not a sentence. */
const NOT_TYPED =
  /^(?:[</>]|\[request interrupted|\[image|continue from where you left off|this session is being continued|summarize the task tool output)|```/i

class ChatReader {
  private readonly totals: MirrorTotals
  private readonly id: string
  private readonly agent: string
  private readonly chat: Chat

  /** Set only while the last event is an answer of the agent. */
  private answer: Answer | undefined

  /** Your last message. It is empty when something else came after it. */
  private task = ''

  constructor(session: Session, totals: MirrorTotals) {
    this.totals = totals
    this.id = `${session.agent}:${session.id}`
    this.agent = AGENTS[session.agent].name
    this.chat = totals.chats.get(this.id) ?? { start: Infinity, end: 0, pairs: [] }
  }

  add(event: Event) {
    if (!(event.at > 0 && event.at <= this.totals.now)) {
      this.answer = undefined
      this.task = ''
      return
    }

    this.chat.start = Math.min(this.chat.start, event.at)
    this.chat.end = Math.max(this.chat.end, event.at)

    // Codex inserts a task_started marker between the agent's answer and the next user message.
    if (event.type === 'turn_start') return

    const answer = this.answer

    this.answer = undefined

    switch (event.type) {
      case 'turn_end':
        this.answer = answerOf(event)
        return
      case 'human':
        this.addMessage(event, answer)
        return
      case 'turn_stop':
        this.task = ''
        if (event.byPerson) this.addStop(event)
        return
      case 'auto':
      case 'compacted':
        this.task = ''
    }
  }

  private addStop({ at }: Moment) {
    if (this.totals.isNew(`${this.id}:${at}:stop`)) this.totals.stops[new Date(at).getHours()]!++
  }

  private addMessage(message: HumanEvent, answer: Answer | undefined) {
    const { totals, agent } = this
    const { at } = message
    const text = typedText(message)
    if (text && !totals.isNew(`${this.id}:${at}:${text}`)) return

    const words = countWords(text)
    const task = this.task

    this.task = message.queued || !words ? '' : excerpt(text)

    if (!words) return

    totals.chats.set(this.id, this.chat)
    totals.addMessage(at, agent, words)

    const isReply = !!answer && !message.queued && answer.at < at
    if (isReply) this.chat.pairs.push(pairOf(answer, text, at, agent))

    if (isReply && task && words >= 3) {
      totals.followups.push({ at, agent, task, reply: excerpt(text) })
    }

    for (const { text: sentence, rule } of requestsIn(text)) {
      const sample = { at, agent, text: sentence, after: isReply }
      totals.addRequest(rule ?? sentence, this.id, sample)
    }
  }
}

function answerOf({ at, lastText }: { at: number; lastText?: unknown }): Answer | undefined {
  const text = typeof lastText === 'string' ? lastText.trim() : ''
  return text ? { at, text } : undefined
}

/** The words of a message, or nothing when the app wrote it or when it is a long paste. */
function typedText(message: HumanEvent): string {
  const text = typeof message.text === 'string' ? message.text.trim() : ''
  return text.length > MAX_WORD_COUNT_LENGTH || NOT_TYPED.test(text) ? '' : text
}

const pairOf = (answer: Answer, reply: string, at: number, agent: string): Pair => ({
  at,
  agent,
  said: answer.text.length > 260 ? `…${answer.text.slice(-259)}` : answer.text,
  reply,
  cue: cueOf(answer.text),
})
