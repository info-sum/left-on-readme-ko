import { hourName, plural } from '../../../src/shared/format.ts'

const AXIS = [0, 6, 12, 18, 23]

export function Hours({ hours }: { hours: number[] }) {
  const max = Math.max(...hours)
  const peak = hours.indexOf(max)

  return (
    <figure class="day">
      <div
        class="hours"
        role="img"
        aria-label={`Messages by hour. The busiest hour starts at ${hourName(peak)} with ${max} messages.`}
      >
        {hours.map((messages, hour) => (
          <i
            key={hourName(hour)}
            class={hour === peak ? 'peak' : ''}
            title={`${hourName(hour)}: ${plural(messages, 'message')}`}
            style={{ height: `${(messages / Math.max(1, max)) * 100}%` }}
          />
        ))}
      </div>
      <figcaption>
        {AXIS.map((hour) => (
          <span key={hour}>{hourName(hour)}</span>
        ))}
      </figcaption>
    </figure>
  )
}
