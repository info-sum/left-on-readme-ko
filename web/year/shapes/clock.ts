import type { YearFacts } from '../../../src/reports/facts.ts'
import type { Box } from '../../drawing/canvas.ts'
import { type Circle, FULL_TURN, fitInto, type Point, shortSide, split } from './geometry.ts'

const INNER = 6.4
const RADIUS = 0.43
const EDGE = 0.6

export const angleOf = (hour: number) => ((hour + 0.5) / 24) * FULL_TURN

export const onCircle = (angle: number, radius: number): Point => ({
  x: Math.sin(angle) * radius,
  y: -Math.cos(angle) * radius,
})

/** 24 petals around a circle. Each fills outwards, so a busy hour is a long petal. */
export function clock({ length, hours }: YearFacts, box: Box) {
  const dots = split(length, hours).flatMap((count, hour) =>
    petal(count, angleOf(hour)).map((point) => ({ ...point, hour })),
  )

  // Most people have quiet hours, so the clock is not round. The space
  // goes to the petals that exist.
  const xs = dots.map((dot) => dot.x)
  const ys = dots.map((dot) => dot.y)

  const edges = {
    x0: Math.min(-INNER, ...xs) - EDGE,
    x1: Math.max(INNER, ...xs) + EDGE,
    y0: Math.min(-INNER, ...ys) - EDGE,
    y1: Math.max(INNER, ...ys) + EDGE,
  }

  const { x, y, zoom } = fitInto(box, edges, shortSide(box) / 17)

  return {
    center: { x, y },
    inner: INNER * zoom,
    dots: dots.map((dot): Circle & { hour: number } => ({
      hour: dot.hour,
      x: x + dot.x * zoom,
      y: y + dot.y * zoom,
      r: RADIUS * zoom,
    })),
  }
}

/** Rows of dots around an angle. A row further out is longer, so it holds more. */
function petal(count: number, angle: number): Point[] {
  const points: Point[] = []

  for (let row = 0; points.length < count; row++) {
    const radius = INNER + row + 0.7
    const places = Math.max(1, Math.floor((radius * FULL_TURN * 0.94) / 24))
    const inRow = Math.min(places, count - points.length)

    for (let i = 0; i < inRow; i++) {
      points.push(onCircle(angle + (i - (inRow - 1) / 2) / radius, radius))
    }
  }

  return points
}
