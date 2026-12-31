import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import type { Report } from '../../src/reports/review.ts'
import type { Habit, Year } from '../../src/reports/year.ts'
import { RULE_FILES } from '../../src/shared/agents.ts'
import { present, sum } from '../../src/shared/collections.ts'
import { count } from '../../src/shared/format.ts'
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
      title: `멈춘 대화 ${count(waiting)}개 다시 보기`,
      body: (
        <>
          <p>질문에 답하지 않았거나 도중에 멈춘 대화예요. 다시 여는 명령어도 확인할 수 있어요.</p>
          <button onClick={onOpenInbox}>대화 보기(영문)</button>
        </>
      ),
    },
    unusedSkills > 0 && {
      title: `스킬 ${count(unusedSkills)}개 점검하기`,
      body: <p>설치했지만 저장된 대화에서 사용 기록을 찾지 못한 스킬이에요.</p>,
    },
    late.prompts >= LATE_HABIT && {
      title: '새벽에는 쉬어 가기',
      body: <p>자정부터 새벽 5시까지 메시지를 {count(late.prompts)}개 보냈어요.</p>,
    },
    projects.left.length > 0 && {
      title: '미뤄 둔 작업 마무리하기',
      body: <p>폴더 {count(projects.left.length)}개에서 두 달 이상 작업 기록이 없어요.</p>,
    },
  ]).slice(0, MOST_PLANS)

  const hasRoom = !plans.length || (agents.length < 2 && plans.length < MOST_PLANS)

  return hasRoom ? [...plans, readmePlan(plans.length > 0)] : plans
}

const readmePlan = (_hasOthers: boolean): Plan => ({
  title: 'README 읽기',
  body: <p>사용법과 기록 범위를 확인해 보세요.</p>,
})

const rulesPlan = (habits: Habit[]): Plan => ({
  title: '반복하는 요청은 규칙으로 저장하기',
  body: (
    <>
      <p>
        대화 {count(habits[0]!.chats)}개에서 같은 요청을 했어요. {RULE_FILES}에 적어 두면 편해요.
      </p>
      <More label={`요청 ${count(habits.length)}개 중 선택`}>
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
                <small>대화 {count(habit.chats)}개에서 요청</small>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {picked.length > 0 && (
        <CopyButton text={text} label={`규칙 ${count(picked.length)}개 복사`} />
      )}
    </>
  )
}
