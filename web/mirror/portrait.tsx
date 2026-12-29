import { useState } from 'preact/hooks'
import type { Lengths } from '../../src/metrics/activity.ts'
import { plural } from '../../src/shared/format.ts'
import type { Children } from '../ui/blocks.tsx'
import { dayOf, mirror } from './data.ts'
import { Dial, hourText } from './dial.tsx'

const ENOUGH = 10

type Row = Lengths & { name: string }

const WEEKS: Row[] = mirror.weeks.toReversed().map((week) => ({ ...week, name: dayOf(week.start) }))

const VIEWS = {
  rhythm: { button: '24 hours', title: 'Your rhythm' },
  agents: { button: 'By agent', title: 'Agent comparison' },
  weeks: { button: 'Over time', title: 'Eight weeks' },
}

type View = keyof typeof VIEWS

const VIEW_NAMES = Object.keys(VIEWS) as View[]

export function Portrait({ onCoach }: { onCoach: () => void }) {
  const [view, setView] = useState<View>('rhythm')

  return (
    <main class="portrait">
      <section key={view}>
        <small>
          0{VIEW_NAMES.indexOf(view) + 1} / 03　 ·　 {VIEWS[view].title}
        </small>
        {view === 'rhythm' && <Rhythm />}
        {view === 'agents' && <AgentComparison />}
        {view === 'weeks' && <WeekComparison />}
        <button class="primary" onClick={onCoach}>
          Build your next prompt <b>↗</b>
        </button>
      </section>
      {view === 'rhythm' && (
        <figure>
          <Dial />
          <figcaption>Explore the dial by hour · {mirror.zone}</figcaption>
        </figure>
      )}
      {view === 'agents' && <Chart key="agents" label="Agent" rows={mirror.agents} />}
      {view === 'weeks' && <Chart key="weeks" label="From" rows={WEEKS} />}
      <div class="switch">
        {VIEW_NAMES.map((name) => (
          <button key={name} aria-pressed={name === view} onClick={() => setView(name)}>
            {VIEWS[name].button}
          </button>
        ))}
      </div>
    </main>
  )
}

function Rhythm() {
  const { day, night, agents } = mirror
  if (day.count >= ENOUGH && night.count >= ENOUGH) return <DayAndNight />

  const [first, second] = agents
  if (first && second && second.count >= ENOUGH) return <TwoAgents first={first} second={second} />

  return <BusiestHour />
}

const DayAndNight = () => (
  <>
    <Versus
      first="By day, you write"
      firstWords={mirror.day.median}
      second="After midnight,"
      secondWords={mirror.night.median}
    />
    <p>
      Median length across {mirror.day.count} daytime messages (9 am to 6 pm) and{' '}
      {mirror.night.count} late messages (midnight to 5 am).
    </p>
    <Legend />
  </>
)

const TwoAgents = ({ first, second }: { first: Row; second: Row }) => (
  <>
    <Versus
      first={`${first.name}:`}
      firstWords={first.median}
      second={`${second.name}:`}
      secondWords={second.median}
    />
    <p>
      Median length across {first.count} messages to {first.name} and {second.count} to{' '}
      {second.name}. The dial shows all agents.
    </p>
    <p class="note">
      Only {Math.min(mirror.day.count, mirror.night.count)} messages in the smaller time window. We
      need {ENOUGH} in each to compare day and night.
    </p>
  </>
)

function BusiestHour() {
  const counts = mirror.hours.map((hour) => hour.count)
  const most = Math.max(...counts)
  const isSmall = mirror.count < ENOUGH

  return (
    <>
      <h1>
        {isSmall ? 'Your first' : 'Your busiest hour starts at'}{' '}
        <i>{isSmall ? plural(mirror.count, 'message') : hourText(counts.indexOf(most))}.</i>
      </h1>
      <p>
        {isSmall ? 'Your history is still small.' : `${plural(most, 'message')} in that hour.`} A
        comparison needs {ENOUGH} messages by day and {ENOUGH} after midnight.
      </p>
      <Legend />
    </>
  )
}

const Legend = () => (
  <div class="legend">
    <span>Day</span>
    <span>Twilight</span>
    <span>Night</span>
  </div>
)

const AgentComparison = () => (
  <>
    <Ends rows={mirror.agents.slice(0, 2)}>
      Your messages by <i>agent.</i>
    </Ends>
    <p>Median words per message. Different tasks can change how much you write.</p>
  </>
)

const WeekComparison = () => (
  <>
    <Ends rows={[WEEKS.at(0), WEEKS.at(-1)]} names={['First week', 'Latest week']}>
      Your last <i>eight weeks.</i>
    </Ends>
    <p>Median words per message for each seven-day period. The latest period includes today.</p>
  </>
)

type EndsProps = Children & { rows: (Row | undefined)[]; names?: [string, string] }

/** A headline that compares two rows, or a plain one when there is not enough to compare. */
function Ends({ rows: [first, second], names, children }: EndsProps) {
  if (!first || !second || first.count < ENOUGH || second.count < ENOUGH) {
    return <h1>{children}</h1>
  }

  return (
    <Versus
      first={`${names?.[0] ?? first.name}:`}
      firstWords={first.median}
      second={`${names?.[1] ?? second.name}:`}
      secondWords={second.median}
    />
  )
}

type VersusProps = { first: string; firstWords: number; second: string; secondWords: number }

const Versus = ({ first, firstWords, second, secondWords }: VersusProps) => (
  <h1>
    {first} <em>{plural(firstWords, 'word')}.</em>
    <br />
    {second} <i>{plural(secondWords, 'word')}.</i>
  </h1>
)

function Chart({ label, rows }: { label: string; rows: Row[] }) {
  const most = Math.max(1, ...rows.map((row) => row.median))

  return (
    <div class="chart">
      <small>{label} · messages / median words</small>
      {rows.map(({ name, count, median }) => (
        <div class="bar" key={name}>
          <span>
            {name} <sub>{count}</sub>
          </span>
          <svg width="100%" height="8" aria-hidden="true">
            <rect x="0" y="0" width={`${(100 * median) / most}%`} height="8" rx="4" />
          </svg>
          <strong>{count ? median : '–'}</strong>
        </div>
      ))}
    </div>
  )
}
