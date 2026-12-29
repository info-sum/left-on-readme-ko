import type { Review, Times } from '../../../src/reports/review.ts'
import { AGENTS, list } from '../../../src/shared/agents.ts'
import { present } from '../../../src/shared/collections.ts'
import { dateRange, duration, percent, plural } from '../../../src/shared/format.ts'
import { Bars } from '../../ui/bars.tsx'
import { NamedAgent } from '../../ui/logos.tsx'
import { type Bubble, type Question, say, wide } from '../bubbles.ts'
import type { MethodId } from './methods.tsx'

const ENOUGH_MESSAGES = 20

export type Rank = {
  ask: string
  title: string
  method: MethodId
  value: (review: Review) => number | undefined
  show: (review: Review) => string
  note?: (review: Review) => string
  isLowFirst?: boolean
}

export const showTimes = ({ median, values }: Times): string => {
  if (median !== undefined) return duration(median)
  return values?.length ? values.map(duration).join(', ') : 'No reply yet'
}

const hasEnoughMessages = ({ style }: Review) => style.messages >= ENOUGH_MESSAGES

const stopsInTenChats = ({ fights, conversations }: Review) =>
  Math.round((fights.stopped / conversations) * 100) / 10

const CONVERSATIONS: Rank = {
  ask: 'Who do I use most?',
  title: 'Conversations with each agent',
  method: 'chats',
  value: (review) => review.conversations,
  show: (review) => plural(review.conversations, 'conversation'),
  note: dateRange,
}

const FASTEST: Rank = {
  ask: 'Who answers first?',
  title: 'Who answers first',
  method: 'waits',
  value: (review) => review.agentTimes.median,
  show: (review) => showTimes(review.agentTimes),
  isLowFirst: true,
}

const WAITING: Rank = {
  ask: 'Who do I keep waiting?',
  title: 'Who you keep waiting',
  method: 'waits',
  value: (review) => review.you.median,
  show: (review) => showTimes(review.you),
}

const STOPPED: Rank = {
  ask: 'Who do I stop most?',
  title: 'Who you stop most, in 10 conversations',
  method: 'stops',
  value: stopsInTenChats,
  show: (review) => String(stopsInTenChats(review)),
}

const wordRank = (list: 'nice' | 'swear', ask: string, title: string): Rank => ({
  ask,
  title,
  method: 'manners',
  value: (review) =>
    hasEnoughMessages(review) ? review.style.counts[list] / review.style.messages : undefined,
  show: (review) =>
    hasEnoughMessages(review)
      ? percent(review.style.counts[list], review.style.messages)
      : 'Too few messages',
})

const NICE = wordRank('nice', 'Who hears please or thanks?', 'Who hears please or thanks')
const SWEARS = wordRank('swear', 'Who hears the swear words?', 'Who hears the swear words')

const TOO_LONG: Rank = {
  ask: 'Whose chats got too long?',
  title: 'Whose chats got too long',
  method: 'forgot',
  value: ({ agent, forgot }) => (AGENTS[agent].logsForgetting ? forgot.total : undefined),
  show: ({ agent, forgot }) =>
    AGENTS[agent].logsForgetting ? plural(forgot.total, 'time') : 'Not in its log',
}

export const ranksFor = (reviews: Review[]): Rank[] =>
  present([
    CONVERSATIONS,
    FASTEST,
    WAITING,
    STOPPED,
    reviews.some(hasEnoughMessages) && NICE,
    reviews.some(({ forgot }) => forgot.total > 0) && TOO_LONG,
    reviews.some((review) => hasEnoughMessages(review) && review.style.counts.swear) && SWEARS,
  ])

export function mostUsed(reviews: Review[]): string {
  const most = Math.max(...reviews.map((review) => review.conversations))
  const top = reviews.filter((review) => review.conversations === most)
  if (top.length === reviews.length) return 'You use all your agents equally'

  return `You use ${list(top.map((review) => AGENTS[review.agent].name))} the most`
}

export const ConversationRanking = ({ reviews }: { reviews: Review[] }) => (
  <Ranking reviews={reviews} rank={CONVERSATIONS} />
)

export const compareQuestions = (reviews: Review[]): Question[] =>
  ranksFor(reviews)
    .filter((rank) => rank !== CONVERSATIONS)
    .map((rank) => ({
      id: rank.title,
      isTopic: true,
      ask: rank.ask,
      method: rank.method,
      bubbles: present([
        wide(<Ranking reviews={reviews} rank={rank} />),
        rank === STOPPED && refusalNote(reviews),
      ]),
    }))

function refusalNote(reviews: Review[]): Bubble | undefined {
  const silent = reviews
    .filter(({ agent }) => !AGENTS[agent].logsRefusals)
    .map(({ agent }) => AGENTS[agent].name)
  if (!silent.length) return

  const verb = silent.length > 1 ? 'do' : 'does'

  return say(`Refused actions are not here, because ${list(silent)} ${verb} not log them.`)
}

function Ranking({ reviews, rank }: { reviews: Review[]; rank: Rank }) {
  const { title, value, show, note, isLowFirst } = rank

  const order = (review: Review) => {
    const known = value(review)
    if (known === undefined) return Infinity

    return isLowFirst ? known : -known
  }

  const sorted = reviews.toSorted((a, b) => order(a) - order(b) || 0)

  return (
    <div class="panel">
      <h3>{title}</h3>
      <Bars
        rows={sorted.map((review) => ({
          key: review.agent,
          name: <NamedAgent agent={review.agent} />,
          text: show(review),
          note: note?.(review),
          value: value(review),
        }))}
      />
    </div>
  )
}
