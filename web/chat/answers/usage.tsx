import type { ComponentChildren } from 'preact'
import type { Activity } from '../../../src/metrics/activity.ts'
import type { Review } from '../../../src/reports/review.ts'
import { AGENTS } from '../../../src/shared/agents.ts'
import { type Count, present } from '../../../src/shared/collections.ts'
import { count, hourName, percent, plural } from '../../../src/shared/format.ts'
import { Bars, TopBars } from '../../ui/bars.tsx'
import { More } from '../../ui/blocks.tsx'
import { NamedAgent } from '../../ui/logos.tsx'
import { type Question, say, wide } from '../bubbles.ts'
import { dayDate } from './dates.ts'
import { Days } from './days.tsx'
import { ExactNumbers } from './exact-numbers.tsx'
import { Hours } from './hours.tsx'

type Summary = NonNullable<Activity['all']>
type AgentSummary = Activity['agents'][number]

const ENOUGH_PROMPTS = 10
const NO_DATES = 'No saved prompts have a usable date.'

/** What each answer needs. The numbers are for one agent or for all of them together. */
type Usage = {
  data: Activity
  numbers: Summary
  agents: AgentSummary[]
  isGroup: boolean
  we: 'I' | 'We'
}

/**
 * The questions about how you use your agents. A question without data has no
 * good answer, so nobody can ask it.
 */
export function usageQuestions(data: Activity, reviews: Review[]): Question[] {
  const isGroup = reviews.length > 1

  const agents = isGroup
    ? data.agents
    : data.agents.filter(({ agent }) => agent === reviews[0]!.agent)

  const numbers = isGroup ? data.all! : agents[0]!
  const usage: Usage = { data, numbers, agents, isGroup, we: isGroup ? 'We' : 'I' }

  return present([
    hoursQuestion(usage),
    numbers.skills.length > 0 && skillsQuestion(usage),
    unusedSkillsQuestion(reviews),
    streakQuestion(usage),
    projectsQuestion(usage),
  ]).map((question) => ({ ...question, isTopic: true }))
}

type AgentBar = { value: number; text: string; note?: string }

/** One bar for each agent. It needs two agents, because one bar compares nothing. */
const AgentBars = ({
  agents,
  show,
}: {
  agents: AgentSummary[]
  show: (a: AgentSummary) => AgentBar
}) => (
  <Bars
    rows={agents
      .map((summary) => ({
        key: summary.agent,
        name: <NamedAgent agent={summary.agent} />,
        ...show(summary),
      }))
      .sort((a, b) => b.value - a.value)}
  />
)

function hoursQuestion(usage: Usage): Question {
  const { numbers, agents, isGroup } = usage
  const { daytime, night } = numbers
  const canCompare = daytime.count >= ENOUGH_PROMPTS && night.count >= ENOUGH_PROMPTS

  // Without a comparison this is the same question as the finding `hours`, so
  // only one of them is in the chat.
  const question = canCompare
    ? ({ id: 'portrait', ask: 'Do I change after midnight?', method: 'dayAndNight' } as const)
    : ({ id: 'hours', ask: 'When am I most talkative?', method: 'hours' } as const)

  if (!numbers.count) return { ...question, bubbles: [say(NO_DATES)] }

  return {
    ...question,
    bubbles: present([
      ...(canCompare ? dayAndNight(numbers) : busiestHour(numbers)),
      isGroup &&
        wide(
          <>
            <h3>Your median prompt to each of us</h3>
            <AgentBars
              agents={agents}
              show={({ count: prompts, median }) => ({
                value: prompts ? median : 0,
                text: prompts ? plural(median, 'word') : 'No dated prompts',
                note: plural(prompts, 'prompt'),
              })}
            />
          </>,
        ),
      say(<HoursAndWeeks {...usage} canCompare={canCompare} />),
    ]),
  }
}

function dayAndNight({ daytime, night }: Summary) {
  const times = [
    { key: 'day', name: '09:00 to 18:00', ...daytime },
    { key: 'night', name: 'Midnight to 05:00', ...night },
  ]

  return [
    say(
      <>
        By day, your median prompt is <b>{plural(daytime.median, 'word')}</b>.
      </>,
    ),
    say(
      <>
        After midnight? <b>{plural(night.median, 'word')}.</b>
      </>,
    ),
    wide(
      <>
        <Bars
          rows={times.map(({ key, name, median, count: prompts }) => ({
            key,
            name,
            value: median,
            text: plural(median, 'word'),
            note: plural(prompts, 'prompt'),
          }))}
          leader={Math.max(daytime.median, night.median)}
        />
        <p>{nightChange(daytime.median, night.median)}</p>
      </>,
    ),
  ]
}

/** Medians can be equal, or zero when a prompt has no words. */
function nightChange(day: number, night: number): string {
  const shorter = Math.min(day, night)
  const longer = Math.max(day, night)

  if (day === night) return 'The dark changes nothing.'

  if (shorter && longer / shorter < 1.05) {
    return 'That is almost the same. The dark changes nothing.'
  }

  const size = shorter
    ? `${count(Math.round((longer / shorter) * 10) / 10)} times as long`
    : 'longer'

  return day > night
    ? `Your daytime prompts are ${size}. After midnight, I guess the rest.`
    : `Your prompts after midnight are ${size}. I read all of it.`
}

function busiestHour({ hours, night }: Summary) {
  const prompts = hours.map((hour) => hour.count)
  const most = Math.max(...prompts)

  return [
    say(
      <>
        Your busiest hour starts at <b>{hourName(prompts.indexOf(most))}</b>. You sent{' '}
        {plural(most, 'prompt')} in that hour.
      </>,
    ),
    wide(
      <>
        <Hours hours={prompts} />
        <p>
          {night.count
            ? `${plural(night.count, 'prompt')} came between midnight and 05:00.`
            : 'Never between midnight and 05:00.'}
        </p>
      </>,
    ),
  ]
}

/** An hour or a week without prompts has no typical length. */
const medianCell = (lengths: { count: number; median: number }) =>
  lengths.count ? lengths.median : '–'

const HoursAndWeeks = ({ data, numbers, canCompare }: Usage & { canCompare: boolean }) => (
  <More label="Show me by hour and week">
    <p>
      {plural(numbers.count, 'prompt')} in {plural(numbers.chats, 'chat')}. Times follow {data.zone}
      .{' '}
      {!canCompare &&
        `To compare day and night, I need ${ENOUGH_PROMPTS} prompts from 09:00 to 18:00 and ${ENOUGH_PROMPTS} from midnight to 05:00.`}
    </p>
    <ExactNumbers
      columns={['Hour', 'Prompts', 'Median words', 'Stops']}
      rows={numbers.hours.flatMap((prompts, hour) => {
        const stops = numbers.stops[hour]!
        if (!prompts.count && !stops) return []

        return [[hourName(hour), prompts.count, medianCell(prompts), stops]]
      })}
    />
    <ExactNumbers
      columns={['Week from', 'Prompts', 'Median words']}
      rows={numbers.weeks.map((week) => [dayDate(week.first), week.count, medianCell(week)])}
    />
  </More>
)

const skillsQuestion = ({ numbers: { skills }, we }: Usage): Question => ({
  id: 'skills',
  ask: 'Which skills do I use most?',
  method: 'skills',
  bubbles: [
    say(
      <>
        Your chats mention <b>{plural(skills.length, 'skill')}</b>. Here’s how often.
      </>,
    ),
    wide(
      <NameBars
        names={skills}
        unit="chat"
        labelForRest={(n) => `Show ${plural(n, 'more skill')}`}
      />,
    ),
    say(
      `${we} count each skill once per chat. A request or a file reference doesn’t prove it ran.`,
    ),
  ],
})

type NameBarsProps = {
  names: Count[]
  unit: string
  labelForRest: (count: number) => string
}

export const NameBars = ({ names, unit, labelForRest }: NameBarsProps) => (
  <TopBars
    rows={names.map(({ name, count: times }) => ({
      key: name,
      name,
      value: times,
      text: plural(times, unit),
    }))}
    labelForRest={labelForRest}
  />
)

export const SkillList = ({ names }: { names: string[] }) => (
  <ul class="skills">
    {names.map((name) => (
      <li key={name}>{name}</li>
    ))}
  </ul>
)

function unusedSkillsQuestion(reviews: Review[]): Question | undefined {
  const isUseful = reviews.some(({ setup }) => setup && setup.installed > setup.recent)
  if (!isUseful) return

  return {
    id: 'unseen',
    ask: 'Which skills never came up?',
    method: 'unusedSkills',
    bubbles: reviews.flatMap(({ agent, setup }) =>
      setup?.installed ? [say(unusedSkills(AGENTS[agent].name, setup))] : [],
    ),
  }
}

function unusedSkills(name: string, setup: NonNullable<Review['setup']>): ComponentChildren {
  const { notSeen, recent, installed } = setup
  if (installed === recent) {
    return `All your ${name} skills were installed after the first saved chat. It’s too early to tell.`
  }

  return (
    <>
      {notSeen.length ? (
        <More label={`${name}: ${plural(notSeen.length, 'skill')} missing from your saved logs`}>
          <SkillList names={notSeen} />
        </More>
      ) : (
        `Your logs mention every ${name} skill we checked.`
      )}
      {recent > 0 && ` Skipped ${plural(recent, 'skill')} installed after the first saved log.`}
    </>
  )
}

function streakQuestion({ data, numbers: { streak } }: Usage): Question {
  const { active, first, missed, longest, end, current, recent, today } = streak
  const question = { id: 'streak', ask: 'Did I miss a day?', method: 'streak' } as const

  if (!active) return { ...question, bubbles: [say(NO_DATES)] }

  return {
    ...question,
    bubbles: [
      say(
        <>
          You sent prompts on <b>{plural(active, 'day')}</b> since {dayDate(first)}.{' '}
          {missed ? `${plural(missed, 'full day')} had no saved prompts.` : 'No gaps so far.'}
        </>,
      ),
      say(
        <>
          Your longest streak was <b>{plural(longest, 'day')}</b>
          {longest > 1 && `, from ${dayDate(end - longest + 1)} to ${dayDate(end)}`}.{' '}
          {current
            ? `You’re at ${plural(current, 'day')} now.`
            : 'Your next prompt starts a new streak.'}
        </>,
      ),
      say(
        <>
          <Days streak={streak} />
          <More
            label={
              recent.length > 1
                ? `Show the last ${plural(recent.length, 'day')} in numbers`
                : 'Show today in numbers'
            }
          >
            <p>
              Days follow {data.zone}. Today doesn’t count as a gap. Missing logs can leave gaps.
            </p>
            <ExactNumbers
              columns={['Day', 'Prompts']}
              rows={recent
                .toReversed()
                .map((prompts, daysAgo) => [dayDate(today - daysAgo), prompts])}
            />
          </More>
        </>,
      ),
    ],
  }
}

function projectsQuestion({ numbers: { count: prompts, chats, projects } }: Usage): Question {
  const [top] = projects

  return {
    id: 'projects',
    ask: 'Which projects kept me busy?',
    method: 'projects',
    bubbles: present([
      say(
        <>
          You sent <b>{plural(prompts, 'prompt')}</b> in {plural(chats, 'chat')}.{' '}
          {projects.length > 1 && top && top.prompts > 0 && (
            <>
              {percent(top.prompts, prompts)} went to <b>{top.name}</b>.
            </>
          )}
        </>,
      ),
      projects.length > 0 &&
        wide(
          <TopBars
            rows={projects.map((project) => ({
              key: project.name,
              name: project.name,
              value: project.prompts,
              text: plural(project.prompts, 'prompt'),
              note: plural(project.sessions, 'session'),
            }))}
            labelForRest={(n) => `Show ${plural(n, 'other folder')}`}
          />,
        ),
      say('One project can have several folders. The logs don’t say which features shipped.'),
    ]),
  }
}
