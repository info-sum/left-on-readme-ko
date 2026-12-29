import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import type { Report } from '../../src/reports/review.ts'
import type { Habit, Year } from '../../src/reports/year.ts'
import { RULE_FILES } from '../../src/shared/agents.ts'
import { present, sum } from '../../src/shared/collections.ts'
import { count, plural } from '../../src/shared/format.ts'
import { countOpenChats } from '../chat/answers/inbox.tsx'
import { More } from '../ui/blocks.tsx'
import { CopyButton } from '../ui/copy-button.tsx'

const MOST_PLANS = 3
const LATE_HABIT = 20

type Plan = { title: string; body: ComponentChildren }
type PlansProps = { year: Year; report: Report; onOpenInbox: () => void }

export const Plans = (props: PlansProps) => (
  <ol class="plans">
    {plansFor(props).map(({ title, body }, i) => (
      <li key={title} style={{ '--at': i }}>
        <h2>{title}</h2>
        {body}
      </li>
    ))}
  </ol>
)

function plansFor({ year, report, onOpenInbox }: PlansProps): Plan[] {
  const { habits, late, projects, agents } = year
  const waiting = countOpenChats(report.reviews).All
  const unusedSkills = sum(report.reviews.map(({ setup }) => setup?.notSeen.length ?? 0))

  const plans = present<Plan>([
    habits.length > 0 && rulesPlan(habits),
    waiting > 0 && {
      title: `Answer ${waiting === 1 ? 'one chat' : `${count(waiting)} chats`}`,
      body: (
        <>
          <p>
            They end with our question or with your stop. Each one comes with the command that opens
            it again.
          </p>
          <button onClick={onOpenInbox}>Show them</button>
        </>
      ),
    },
    unusedSkills > 0 && {
      title: `Clean out ${plural(unusedSkills, 'skill')}`,
      body: (
        <p>
          You installed them, and no saved chat used them. The chat with each agent has the list.
        </p>
      ),
    },
    late.prompts >= LATE_HABIT && {
      title: 'Go to bed',
      body: (
        <p>
          {plural(late.prompts, 'message')} after midnight. The bug will be there in the morning. So
          will we.
        </p>
      ),
    },
    projects.left.length > 0 && {
      title: 'Finish one thing',
      body: (
        <p>
          {plural(projects.left.length, 'folder')} had a good start and then two months of silence.
          Pick one, or delete it in peace.
        </p>
      ),
    },
  ]).slice(0, MOST_PLANS)

  const hasRoom = !plans.length || (agents.length < 2 && plans.length < MOST_PLANS)

  return hasRoom ? [...plans, readmePlan(plans.length > 0)] : plans
}

const readmePlan = (hasOthers: boolean): Plan => ({
  title: 'Read the README',
  body: <p>{hasOthers ? 'We have no other complaints.' : 'We have no complaints.'}</p>,
})

const rulesPlan = (habits: Habit[]): Plan => ({
  title: 'Say it once',
  body: (
    <>
      <p>
        You asked for the same thing in {plural(habits[0]!.chats, 'chat')}. Put it in {RULE_FILES},
        and you never type it again.
      </p>
      <More label={`Choose from ${plural(habits.length, 'request')}`}>
        <RulePicker habits={habits} />
      </More>
    </>
  ),
})

function RulePicker({ habits }: { habits: Habit[] }) {
  const [picked, setPicked] = useState(() => habits.filter(({ known }) => known))

  const toggle = (habit: Habit) =>
    setPicked(
      picked.includes(habit) ? picked.filter((other) => other !== habit) : [...picked, habit],
    )

  const text = habits
    .filter((habit) => picked.includes(habit))
    .map(({ rule }) => `- ${rule}`)
    .join('\n')

  return (
    <>
      <ul class="picks">
        {habits.map((habit) => (
          <li key={habit.rule}>
            <label>
              <input
                type="checkbox"
                checked={picked.includes(habit)}
                onChange={() => toggle(habit)}
              />
              <span>
                {habit.rule}
                <small>asked in {plural(habit.chats, 'chat')}</small>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {picked.length > 0 && (
        <CopyButton text={text} label={`Copy ${plural(picked.length, 'rule')}`} />
      )}
    </>
  )
}
