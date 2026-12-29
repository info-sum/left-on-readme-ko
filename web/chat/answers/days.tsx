import type { Activity } from '../../../src/metrics/activity.ts'
import { plural } from '../../../src/shared/format.ts'
import { dayDate, monthOf, shortDay } from './dates.ts'

type Streak = NonNullable<Activity['all']>['streak']
type Day = { day: number; prompts: number }

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const NAMED_WEEKDAYS = [0, 2, 4, 6]

/** A screen reader does not need a longer list. */
const MOST_NAMED = 12

const weekdayOf = (day: number) => (day + 3) % 7
const weekOf = (day: number) => Math.floor((day + 3) / 7)

export function Days({ streak }: { streak: Streak }) {
  const { today, end, longest, recent } = streak
  const first = today - recent.length + 1
  const columnOf = (day: number) => weekOf(day) - weekOf(first) + 2
  const days = recent.map((prompts, i): Day => ({ day: first + i, prompts }))
  const missed = days.filter(({ day, prompts }) => !prompts && day !== today)

  const kindOf = ({ day, prompts }: Day) => {
    if (!prompts) return ''
    return day <= end && day > end - longest ? 'run' : 'on'
  }

  return (
    <figure class="days">
      <div
        class="grid"
        role="img"
        style={{ '--weeks': columnOf(today) - 1 }}
        aria-label={`Each day from ${dayDate(first)} to ${dayDate(today)}. ${missedText(missed)}`}
      >
        {monthStarts(days, columnOf).map((day) => (
          <b key={day} style={{ gridColumn: columnOf(day) }}>
            {monthOf(day)}
          </b>
        ))}
        {NAMED_WEEKDAYS.map((weekday) => (
          <span key={weekday} style={{ gridRow: weekday + 2 }}>
            {WEEKDAYS[weekday]}
          </span>
        ))}
        {days.map((day) => (
          <i
            key={day.day}
            class={kindOf(day)}
            title={`${dayDate(day.day)}: ${plural(day.prompts, 'prompt')}`}
            style={{ gridRow: weekdayOf(day.day) + 2, gridColumn: columnOf(day.day) }}
          />
        ))}
      </div>
      <figcaption>
        <span>
          <i class="run" />
          Longest streak
        </span>
        <span>
          <i class="on" />
          Other days
        </span>
        {missed.length > 0 && (
          <span>
            <i />
            No saved prompts
          </span>
        )}
      </figcaption>
    </figure>
  )
}

function monthStarts(days: Day[], columnOf: (day: number) => number): number[] {
  const starts = days
    .map(({ day }) => day)
    .filter((day, i) => i === 0 || monthOf(day) !== monthOf(day - 1))

  return starts.filter((day, i) => columnOf(starts[i + 1] ?? Infinity) - columnOf(day) > 1)
}

function missedText(missed: Day[]): string {
  if (!missed.length) return 'No gaps.'

  const names = missed.slice(0, MOST_NAMED).map(({ day }) => shortDay(day))
  const others = missed.length - MOST_NAMED
  const more = others > 0 ? ` and ${plural(others, 'more day')}` : ''

  return `Without saved prompts: ${names.join(', ')}${more}.`
}
