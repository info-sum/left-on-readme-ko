import type { TargetedKeyboardEvent, TargetedPointerEvent } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { count, plural } from '../../src/shared/format.ts'
import { mirror } from './data.ts'
import { drawDial, HOUR_ANGLE } from './draw-dial.ts'

const LABELED_HOURS = [0, 3, 6, 9, 12, 15, 18, 21]
const LABEL_DISTANCE = 303

export const hourText = (hour: number) => `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'}`

export function Dial() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [hour, setHour] = useState<number>()

  useEffect(() => drawDial(canvas.current!), [])

  const clear = () => setHour(undefined)
  const pickHour = (event: TargetedPointerEvent<HTMLDivElement>) => setHour(hourUnderPointer(event))

  const onKeyDown = (event: TargetedKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') clear()

    if (!event.key.startsWith('Arrow')) return

    event.preventDefault()

    const step = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 1
    setHour(((hour ?? 0) + step + 24) % 24)
  }

  return (
    <div
      class="dial"
      role="slider"
      aria-label="Messages by hour"
      tabIndex={0}
      aria-valuemin={0}
      aria-valuemax={23}
      aria-valuenow={hour ?? 0}
      aria-valuetext={spokenHour(hour)}
      onKeyDown={onKeyDown}
      onBlur={clear}
      onPointerLeave={(event) => event.pointerType === 'mouse' && clear()}
      onPointerMove={pickHour}
      onPointerDown={pickHour}
    >
      <canvas ref={canvas} width="1280" height="1280" />
      <svg viewBox="-320 -320 640 640" aria-hidden="true">
        {hour !== undefined && <Pointer hour={hour} />}
        {LABELED_HOURS.map((labeled) => (
          <text
            key={labeled}
            x={Math.sin(labeled * HOUR_ANGLE) * LABEL_DISTANCE}
            y={-Math.cos(labeled * HOUR_ANGLE) * LABEL_DISTANCE + 5}
            text-anchor="middle"
          >
            {String(labeled).padStart(2, '0')}
          </text>
        ))}
      </svg>
      <Readout hour={hour} />
    </div>
  )
}

function spokenHour(hour?: number): string {
  if (hour === undefined) return 'All hours. Use arrow keys to inspect.'

  const { count: messages, median } = mirror.hours[hour]!
  return `${hourText(hour)}: ${plural(messages, 'message')}, median ${plural(median, 'word')}`
}

function hourUnderPointer(event: TargetedPointerEvent<HTMLDivElement>): number | undefined {
  const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
  const x = event.clientX - left - width / 2
  const y = event.clientY - top - height / 2
  if (Math.hypot(x, y) < width / 6) return

  return (24 + Math.round(Math.atan2(x, -y) / HOUR_ANGLE)) % 24
}

const Pointer = ({ hour }: { hour: number }) => (
  <g transform={`rotate(${15 * hour})`}>
    <path d="M-14 -107 L-37 -280 A282 282 0 0 1 37 -280 L14 -107Z" fill="#fff" opacity=".09" />
    <circle cy="-282" r="4" fill="white" />
  </g>
)

function Readout({ hour }: { hour?: number }) {
  if (hour === undefined) {
    return (
      <div class="readout">
        <small>24 hours</small>
        <strong>{count(mirror.count)}</strong>
        <span>{mirror.count === 1 ? 'message' : 'messages'}</span>
      </div>
    )
  }

  const { count: messages, median } = mirror.hours[hour]!

  return (
    <div class="readout">
      <small>{hourText(hour)}</small>
      <strong>{count(messages)}</strong>
      <span>
        {messages ? `${plural(median, 'word')} (median)` : 'messages'}
        <br />
        {plural(mirror.stops[hour]!, 'stop')}
      </span>
    </div>
  )
}
