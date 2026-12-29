import type { Ctx } from '../drawing/canvas.ts'
import { prefersCalm } from '../ui/motion.ts'
import { mirror } from './data.ts'

export const HOUR_ANGLE = Math.PI / 12
const REACH = 320
const PIXELS = 2

const MAX_DOTS_PER_HOUR = 480

/** Each dot has its own glow, so too many of them cannot move without a stutter. */
const MAX_MOVING_DOTS = 2500
const ARRIVE_MS = 1250

const INNER_RING = 108
const OUTER_RING = 282
const RINGS = [INNER_RING, 119, 166, 213, 260, OUTER_RING]
const TICKS = 144
const TICKS_PER_HOUR = TICKS / 24

const NIGHT = '183,159,255'
const TWILIGHT = '255,160,155'
const DAY = '255,201,123'

type Dot = {
  angle: number
  distance: number
  color: string
  size: number
  offset: number
}

function colorOf(hour: number): string {
  if (hour < 5 || hour >= 21) return NIGHT
  return hour < 9 || hour >= 18 ? TWILIGHT : DAY
}

/** The same row of numbers each time, so the dial does not change between two visits. */
function repeatableRandom() {
  let seed = 123
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

function dotsFor(counts: number[]): Dot[] {
  const most = Math.max(1, ...counts)
  const random = repeatableRandom()

  return counts.flatMap((count, hour) => {
    const depth = 15 + 136 * Math.sqrt(count / most)

    return Array.from({ length: Math.min(count, MAX_DOTS_PER_HOUR) }, () => ({
      angle: (hour + random() - 0.5) * HOUR_ANGLE,
      distance: 118 + depth * random() ** 1.45,
      color: colorOf(hour),
      size: 0.7 + random() ** 3 * 2.4,
      offset: random() - 0.5,
    }))
  })
}

export function drawDial(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(PIXELS, 0, 0, PIXELS, REACH * PIXELS, REACH * PIXELS)

  const dots = dotsFor(mirror.hours.map((hour) => hour.count))
  let frame = 0

  const drawFrame = (away: number) => {
    ctx.clearRect(-REACH, -REACH, 2 * REACH, 2 * REACH)
    drawFace(ctx)
    ctx.globalCompositeOperation = 'lighter'

    for (const dot of dots) drawDot(ctx, dot, away)

    ctx.globalCompositeOperation = 'source-over'
  }

  if (prefersCalm.matches || dots.length > MAX_MOVING_DOTS) {
    drawFrame(0)
    return () => {}
  }

  const start = performance.now()

  const animate = (now: number) => {
    const left = Math.max(0, 1 - (now - start) / ARRIVE_MS)
    drawFrame(left ** 3)
    if (left > 0) frame = requestAnimationFrame(animate)
  }

  animate(start)

  return () => cancelAnimationFrame(frame)
}

function drawFace(ctx: Ctx) {
  ctx.lineWidth = 0.8

  for (const ring of RINGS) {
    ctx.strokeStyle = `rgba(214,210,255,${ring === INNER_RING ? 0.3 : 0.1})`
    ctx.beginPath()
    ctx.arc(0, 0, ring, 0, 2 * Math.PI)
    ctx.stroke()
  }

  for (let tick = 1; tick <= TICKS; tick++) {
    const isHour = tick % TICKS_PER_HOUR === 0

    ctx.rotate(HOUR_ANGLE / TICKS_PER_HOUR)
    ctx.strokeStyle = isHour ? '#8a879d' : '#454557'
    ctx.beginPath()
    ctx.moveTo(0, -OUTER_RING)
    ctx.lineTo(0, isHour ? -272 : -278)
    ctx.stroke()
  }
}

function drawDot(ctx: Ctx, dot: Dot, away: number) {
  const { color, size, offset } = dot
  const angle = dot.angle + offset * away * 5
  const distance = dot.distance + offset * away * 190
  const x = Math.sin(angle) * distance
  const y = -Math.cos(angle) * distance
  const reach = size * 6
  const glow = ctx.createRadialGradient(x, y, 0, x, y, reach)

  glow.addColorStop(0, `rgba(${color},.98)`)
  glow.addColorStop(0.13, `rgba(${color},.85)`)
  glow.addColorStop(0.23, `rgba(${color},.16)`)
  glow.addColorStop(1, `rgba(${color},0)`)
  ctx.fillStyle = glow
  ctx.fillRect(x - reach, y - reach, 2 * reach, 2 * reach)
}
