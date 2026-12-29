import type { ComponentChildren } from 'preact'
import type { Review } from '../../../src/reports/review.ts'
import { AGENTS } from '../../../src/shared/agents.ts'
import { present, sum } from '../../../src/shared/collections.ts'
import { count, duration, hourName, moment, percent, plural } from '../../../src/shared/format.ts'
import { Bars } from '../../ui/bars.tsx'
import { More } from '../../ui/blocks.tsx'
import { type Bubble, judge, type Question, say, wide } from '../bubbles.ts'
import { showTimes } from './compare.tsx'
import { Hours } from './hours.tsx'
import { Dialogue, Resume } from './open-chat.tsx'

const SHORTEST_WAIT = 50

export const findingQuestions = (review: Review): Question[] =>
  present([
    waitFinding(review),
    silenceFinding(review),
    fightsFinding(review),
    mannersFinding(review),
    repeatsFinding(review),
    hoursFinding(review),
    forgotFinding(review),
  ]).map((question) => ({ ...question, isTopic: true }))

const proof = (body: ComponentChildren): Bubble => wide(<div class="proof">{body}</div>)

function waitFinding(review: Review): Question {
  const { agent, you, agentTimes } = review
  const yours = you.median
  const theirs = agentTimes.median
  const question = { id: 'wait', ask: 'Who keeps who waiting?', method: 'waits' } as const

  if (yours === undefined || theirs === undefined) {
    return {
      ...question,
      bubbles: [
        judge(say('We have too few replies for a typical time.')),
        proof(
          <p>
            My waits: {showTimes(agentTimes)}. Yours: {showTimes(you)}.
          </p>,
        ),
      ],
    }
  }

  const longest = Math.max(yours, theirs, 1)

  return {
    ...question,
    bubbles: [
      judge(say(`I start to answer in ${duration(theirs)}. You take ${duration(yours)}.`)),
      proof(
        <>
          <div class="scale">
            <Wait name={AGENTS[agent].name} ms={theirs} longest={longest} />
            <Wait name="You" ms={yours} longest={longest} isYou />
          </div>
          <p>
            {compareWaits(yours, theirs)} These are medians from{' '}
            {plural(agentTimes.count, 'first response')} and {plural(you.count, 'reply', 'replies')}{' '}
            from you.
          </p>
        </>,
      ),
    ],
  }
}

type WaitProps = { name: string; ms: number; longest: number; isYou?: boolean }

const Wait = ({ name, ms, longest, isYou }: WaitProps) => (
  <div>
    <span>{name}</span>
    <i class={isYou ? 'you' : ''} style={{ '--part': ms / longest }} />
    <b>{duration(ms)}</b>
  </div>
)

export function compareWaits(yours: number, theirs: number): string {
  const shorter = Math.min(yours, theirs)
  const longer = Math.max(yours, theirs)

  if (shorter < SHORTEST_WAIT) {
    return 'The shorter wait rounds to zero, so there is no useful ratio.'
  }

  const ratio = Math.round((longer / shorter) * 10) / 10
  if (ratio === 1) return 'We are about as fast as each other.'

  return `${yours > theirs ? 'You take' : 'I take'} about ${count(ratio)} times as long.`
}

function silenceFinding({ silence }: Review): Question | undefined {
  if (!silence) return

  const { saidAt } = silence
  const repliedAt = silence.repliedAt!

  return {
    id: 'silence',
    ask: 'What was my longest silence?',
    method: 'silence',
    bubbles: [
      judge(say(`Once, you said nothing for ${duration(repliedAt - saidAt)}.`)),
      proof(
        <>
          <p>
            I finished on {moment(saidAt)}. You came back on {moment(repliedAt)}.
          </p>
          <More label="Show what we both said">
            <Dialogue chat={silence} />
          </More>
        </>,
      ),
    ],
  }
}

function fightsFinding(review: Review): Question {
  const { agent, conversations, fights } = review
  const { stopped, refused, plans, tools, worst } = fights
  const total = stopped + refused

  return {
    id: 'fights',
    ask: 'Do we fight a lot?',
    method: 'fights',
    bubbles: [
      judge(say(fightsText(review))),
      proof(
        <>
          {total > 0 && <p>{rateText(total, conversations, refused ? 'fight' : 'stop')}</p>}
          {!AGENTS[agent].logsRefusals && (
            <p>I do not log refused actions, so nobody can count those.</p>
          )}
          {plans > 0 && (
            <p>
              {total ? 'You also sent back' : 'You did send back'} {plural(plans, 'plan')}.
            </p>
          )}
          {tools.length > 0 && (
            <ul class="tally">
              {tools.map((tool) => (
                <li key={tool.name}>
                  <strong>{count(tool.count)}</strong>You did not let me {tool.name}
                </li>
              ))}
            </ul>
          )}
          {worst && (
            <More label={`Show our worst chat, with ${plural(worst.count, 'fight')}`}>
              <Resume {...worst} />
            </More>
          )}
          {total + plans === 0 && (
            <p>That is {plural(conversations, 'conversation')} without a fight.</p>
          )}
        </>,
      ),
    ],
  }
}

function fightsText({ agent, fights: { stopped, refused, plans } }: Review): string {
  const refusals = plural(refused, 'action')

  if (stopped && refused)
    return `You stopped me ${plural(stopped, 'time')} and refused ${refusals}.`
  if (stopped) return `You stopped me ${plural(stopped, 'time')}.`
  if (refused) return `You never stopped me, but you refused ${refusals}.`
  if (!AGENTS[agent].logsRefusals) return 'You never stopped me.'

  return plans
    ? 'You never stopped me, and you never refused an action.'
    : 'You never stopped me, and you never refused me.'
}

function rateText(times: number, chats: number, name: string): string {
  const isOften = times > chats
  const ratio = Math.round((isOften ? times / chats : chats / times) * 10) / 10
  if (ratio === 1) return `That is about one ${name} in each conversation.`

  return isOften
    ? `That is about ${count(ratio)} ${name}s in each conversation.`
    : `That is about one ${name} for every ${count(ratio)} conversations.`
}

function mannersFinding({ style: { counts, messages } }: Review): Question {
  const kinds = [
    { name: 'Please or thanks', value: counts.nice },
    { name: 'Swear words', value: counts.swear },
    { name: '“I don’t understand”, or similar', value: counts.confused },
  ]

  return {
    id: 'manners',
    ask: 'Am I polite?',
    method: 'manners',
    bubbles: [
      say(
        `I found polite words in ${plural(counts.nice, 'message')} and swear words in ${count(counts.swear)}.`,
      ),
      proof(
        <>
          <Bars
            rows={kinds
              .filter(({ value }) => value > 0)
              .sort((a, b) => b.value - a.value)
              .map(({ name, value }) => ({
                key: name,
                name,
                value,
                text: `${count(value)} of ${count(messages)}`,
                note: `${percent(value, messages)} of your messages`,
              }))}
          />
          <p class="note">
            These counts use English word lists. I skip long messages, code blocks and quoted lines.
            I can’t tell what you meant.
          </p>
        </>,
      ),
    ],
  }
}

function repeatsFinding({ style: { repeated } }: Review): Question | undefined {
  const [most] = repeated
  if (!most) return

  return {
    id: 'repeats',
    ask: 'Do I repeat myself?',
    method: 'repeats',
    bubbles: [
      say(
        `Your most repeated short message appeared ${plural(most.count, 'time')}. I ignore case and punctuation.`,
      ),
      proof(
        <More label="Show what you type again and again">
          <ul class="tally">
            {repeated.map(({ text, count: times }) => (
              <li key={text}>
                <strong>{count(times)}</strong>
                {text}
              </li>
            ))}
          </ul>
        </More>,
      ),
    ],
  }
}

function hoursFinding({ style: { hours } }: Review): Question {
  const peak = hours.indexOf(Math.max(...hours))
  const late = sum(hours.slice(0, 5))

  return {
    id: 'hours',
    ask: 'When do I write to you?',
    method: 'hours',
    bubbles: [
      say(`You write to me most between ${hourName(peak)} and ${hourName(peak + 1)}.`),
      proof(
        <>
          <Hours hours={hours} />
          <p>
            {late > 0
              ? `${plural(late, 'message')} came between midnight and 05:00.`
              : 'Never between midnight and 05:00.'}
          </p>
        </>,
      ),
    ],
  }
}

function forgotFinding({ forgot: { total, asked } }: Review): Question | undefined {
  if (!total) return

  return {
    id: 'forgot',
    ask: 'Do you remember everything?',
    method: 'forgot',
    bubbles: [
      say(`I summarized older messages ${plural(total, 'time')}.`),
      proof(
        <p>
          {asked > 0 && `You requested ${count(asked)} of these summaries. `}The logs cannot tell me
          which details I kept.
        </p>,
      ),
    ],
  }
}
