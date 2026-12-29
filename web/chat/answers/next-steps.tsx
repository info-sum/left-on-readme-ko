import type { Review } from '../../../src/reports/review.ts'
import { AGENTS } from '../../../src/shared/agents.ts'
import { present } from '../../../src/shared/collections.ts'
import { count, date, moment, plural } from '../../../src/shared/format.ts'
import { type Children, More, Section } from '../../ui/blocks.tsx'
import { Command } from '../../ui/copy-button.tsx'
import { COMMAND } from '../../ui/project.ts'
import { findOpenChats } from './inbox.tsx'
import { Dialogue } from './open-chat.tsx'
import { SkillList } from './usage.tsx'

export function NextSteps({ review, hasRules }: { review: Review; hasRules: boolean }) {
  const { name } = AGENTS[review.agent]

  const steps = present([
    openChatStep(review),
    !hasRules && review.canSuggestRules && rulesStep(review),
    review.forgot.total > 0 && shorterChatsStep(review),
    !!review.setup?.notSeen.length && skillsStep(review.setup),
  ])

  if (!steps.length) {
    return (
      <p>
        No suggestions from these logs yet. Check again after a few more conversations with {name}.
      </p>
    )
  }

  return (
    <Section title="What to do next">
      <ul class="todo">{steps}</ul>
    </Section>
  )
}

const Step = ({ title, children }: Children & { title: string }) => (
  <li>
    <h3>{title}</h3>
    <div>{children}</div>
  </li>
)

function openChatStep(review: Review) {
  const [latest] = findOpenChats([review])
  if (!latest) return

  const title = latest.isStopped
    ? 'Review your last stopped chat'
    : 'Review the latest unanswered question'

  return (
    <Step title={title}>
      <More label={`Show the message from ${moment(latest.saidAt)}`}>
        <Dialogue chat={latest} />
      </More>
    </Step>
  )
}

const rulesStep = ({ agent }: Review) => (
  <Step title="Stop repeating yourself">
    <p>
      Ask {AGENTS[agent].name} to suggest rules for {AGENTS[agent].rulesFile}. This sends recent
      messages to your provider and uses your plan.
    </p>
    <Command text={`${COMMAND} rules --with ${agent}`} />
  </Step>
)

const shorterChatsStep = ({ agent, forgot: { total, most } }: Review) => (
  <Step title="Start new chats sooner">
    <p>
      {AGENTS[agent].name} summarized older messages {plural(total, 'time')}
      {most > 1 && `, including ${count(most)} in one chat`}. If context matters, save important
      decisions before starting a new task.
    </p>
  </Step>
)

const skillsStep = ({ notSeen, installed, since, recent }: NonNullable<Review['setup']>) => (
  <Step title="Check your skills">
    <p>
      We found no use of {count(notSeen.length)} of your {plural(installed, 'skill')} since{' '}
      {date(since)}.
      {recent > 0 && ` ${plural(recent, 'other skill is', 'other skills are')} newer than that.`}
    </p>
    <More label={`See the ${plural(notSeen.length, 'skill')}`}>
      <SkillList names={notSeen} />
    </More>
  </Step>
)
