import type { ComponentChildren } from 'preact'
import { cardFacts } from '../../src/reports/facts.ts'
import type { Report, Review } from '../../src/reports/review.ts'
import type { Year } from '../../src/reports/year.ts'
import { AGENTS, NOT_AFFILIATED } from '../../src/shared/agents.ts'
import { present } from '../../src/shared/collections.ts'
import { plural } from '../../src/shared/format.ts'
import { loadingLines } from '../../src/shared/loading-lines.ts'
import type { Agent } from '../../src/shared/types.ts'
import { sourceOf } from '../../src/shared/year-source.ts'
import { type OpenPlayer, Preview } from '../share/preview.tsx'
import { recapReel } from '../share/recap-reel.ts'
import { LoadingLines } from '../ui/blocks.tsx'
import { Command } from '../ui/copy-button.tsx'
import { Face } from '../ui/face.tsx'
import { type Holiday, WISHES } from '../ui/holiday.ts'
import { COMMAND } from '../ui/project.ts'
import { billQuestions } from './answers/bill.tsx'
import { ConversationRanking, compareQuestions, mostUsed } from './answers/compare.tsx'
import { olderQuestion, whatIRead } from './answers/coverage.tsx'
import { findingQuestions } from './answers/findings.tsx'
import { HouseRules } from './answers/house-rules.tsx'
import { countOpenChats, Inbox } from './answers/inbox.tsx'
import { Methods, WhatWeRead } from './answers/methods.tsx'
import { NextSteps } from './answers/next-steps.tsx'
import { usageQuestions } from './answers/usage.tsx'
import { Versus } from './answers/versus.tsx'
import { judge, loud, type Question, say, wide } from './bubbles.ts'
import { reasonFor, verdictOf } from './verdict.ts'

export type View = Agent | 'all'

export const HELLO = 'hello'
export const INBOX = 'inbox'
export const RECAP = 'story'
export const PICK_AGENT = 'pick'

/** How you treat the agent comes before what you use it for. */
const FIRST_FINDINGS = ['wait', 'silence', 'fights']

export type ScriptProps = {
  report: Report
  view: View
  day?: Holiday
  onWatch: OpenPlayer
  onGo: (view: View) => void
  onYear?: () => void
  onBill?: () => void
}

export function scriptFor(props: ScriptProps): Question[] {
  const review = props.report.reviews.find(({ agent }) => agent === props.view)
  return review ? agentScript(props, review) : groupScript(props)
}

function agentScript(props: ScriptProps, review: Review): Question[] {
  const { report, day, onWatch, onYear, onBill } = props
  const { rules, friend, activity } = report
  const facts = cardFacts(review)
  const found = rules?.agent === review.agent ? rules : undefined
  const bill = report.bill?.agents[review.agent]

  const usage = [
    ...(activity ? usageQuestions(activity, [review]) : []),
    ...(bill ? billQuestions({ bill, we: 'I', onOpen: onBill }) : []),
  ]

  const findings = findingQuestions(review).filter(({ id }) => !usage.some((q) => q.id === id))
  const isFirst = ({ id }: Question) => FIRST_FINDINGS.includes(id)
  const greeting = review.status.type === 'Just met' ? 'Hi.' : 'We need to talk.'

  return present([
    {
      id: HELLO,
      ask: '',
      bubbles: [
        say(`${day ? WISHES[day] : ''}${greeting}`),
        say(whatIRead(review, report.retention)),
        judge(loud(`${verdictOf(review)}.`)),
        say(reasonFor(review)),
      ],
    },
    inboxQuestion([review], 'me'),
    ...findings.filter(({ id }) => id === FIRST_FINDINGS[0]),
    olderQuestion(review, report.retention),
    ...findings.filter((question) => isFirst(question) && question.id !== FIRST_FINDINGS[0]),
    ...usage,
    ...findings.filter((question) => !isFirst(question)),
    report.reviews.length === 1 && yearQuestion(report.year, onYear),
    found && {
      id: 'rules',
      isTopic: true,
      ask: 'What do I keep telling you?',
      bubbles: [wide(<HouseRules found={found} />)],
    },
    {
      id: 'next',
      ask: 'What should I do now?',
      bubbles: [wide(<NextSteps review={review} hasRules={!!found} />)],
    },
    {
      id: 'friend',
      ask: 'Is my friend worse?',
      bubbles: [wide(<Versus facts={facts} start={friend} />)],
    },
    AGENTS[review.agent].hasLoadingLine && {
      id: 'tease',
      ask: 'Can you tease me all day?',
      bubbles: [
        say('Yes. I can put your numbers in my loading line in the terminal.'),
        wide(
          <>
            <LoadingLines lines={loadingLines(facts).slice(0, 3)} />
            <Command text={`${COMMAND} spinner`} />
            <p class="note">It asks first, and you can undo it.</p>
          </>,
        ),
      ],
    },
    {
      id: 'about',
      ask: 'How did you count this?',
      bubbles: [
        wide(
          <About report={report}>
            <Methods review={review} rules={found} />
          </About>,
        ),
      ],
    },
    {
      id: RECAP,
      ask: 'Okay, I’m done',
      bubbles: [
        say('One last thing. I made you a recap.'),
        wide(<Preview reel={recapReel(facts)} onOpen={onWatch} />),
      ],
    },
  ])
}

function groupScript({ report, day, onGo, onYear, onBill }: ScriptProps): Question[] {
  const { reviews, activity, year, bill } = report

  return present([
    {
      id: HELLO,
      ask: '',
      bubbles: present([
        loud(`${mostUsed(reviews)}.`),
        day && say(WISHES[day].trim()),
        wide(<ConversationRanking reviews={reviews} />),
      ]),
    },
    inboxQuestion(reviews, 'us'),
    ...compareQuestions(reviews),
    ...(activity ? usageQuestions(activity, reviews) : []),
    ...(bill ? billQuestions({ bill: bill.all, we: 'We', onOpen: onBill }) : []),
    yearQuestion(year, onYear),
    {
      id: 'about',
      ask: 'What did you read?',
      bubbles: [wide(<About report={report} />)],
    },
    {
      id: PICK_AGENT,
      ask: 'Which agent should I open?',
      bubbles: [
        say('Each one has its own numbers.'),
        wide(<AgentList reviews={reviews} onGo={onGo} />),
      ],
    },
  ])
}

function inboxQuestion(reviews: Review[], us: 'me' | 'us'): Question | undefined {
  const { All, Questions, Stops } = countOpenChats(reviews)
  if (!All) return

  const open = present([
    Questions && `left ${plural(Questions, 'question')} on read`,
    Stops && `stopped ${us} and never came back in ${plural(Stops, 'chat')}`,
  ])

  return {
    id: INBOX,
    ask: `What did I leave on read? (${All})`,
    bubbles: [judge(say(`You ${open.join(', and you ')}.`)), wide(<Inbox reviews={reviews} />)],
  }
}

function yearQuestion(year?: Year, onOpen?: () => void): Question | undefined {
  if (!year || !onOpen) return

  const source = sourceOf(year)

  return {
    id: 'year',
    ask: `What about all of ${year.year}?`,
    bubbles: present([
      say(`${plural(year.prompts, 'message')} on ${plural(year.active, 'day')}.`),
      source && say(source),
      wide(
        <button class="open-year" onClick={onOpen}>
          Open your {year.year}
        </button>,
      ),
    ]),
  }
}

const About = ({ report, children }: { report: Report; children?: ComponentChildren }) => (
  <div class="about">
    {children}
    <WhatWeRead report={report} />
    {report.activity && (
      <p>
        Your habits come from saved chats with your prompts, without automated sessions and
        subagents. The bill counts all of them. Missing logs can leave gaps. Times follow{' '}
        {report.activity.zone}.
      </p>
    )}
    <p>
      {report.demo
        ? 'This is a demo with sample chats. It doesn’t read your files.'
        : 'This review was made on your computer. We receive nothing.'}
    </p>
    <p class="note">{NOT_AFFILIATED}</p>
  </div>
)

const AgentList = ({ reviews, onGo }: { reviews: Review[]; onGo: (view: View) => void }) => (
  <ul class="roster">
    {reviews.map((review) => (
      <li key={review.agent}>
        <button onClick={() => onGo(review.agent)}>
          <Face type={review.status.type} />
          <span>
            <b>{AGENTS[review.agent].name}</b>
            <span>{verdictOf(review)}</span>
          </span>
        </button>
      </li>
    ))}
  </ul>
)
