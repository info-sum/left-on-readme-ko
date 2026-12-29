import type { Box } from '../../drawing/canvas.ts'
import {
  type Circle,
  FULL_TURN,
  fitInto,
  GOLDEN_ANGLE,
  type Point,
  range,
  shortSide,
  split,
} from './geometry.ts'

const GAP = 1.4

export function heaps(dots: number, shares: number[], box: Box): (Circle & { heap: number })[] {
  const counts = split(dots, shares)
  const radii = counts.map((count) => Math.sqrt(count) + 0.7)

  const centers = radii.map((radius, i): Point => {
    if (i === 0) return { x: 0, y: 0 }

    const angle = -Math.PI / 5 + ((i - 1) / (radii.length - 1)) * FULL_TURN
    const distance = radii[0]! + radius + GAP

    return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance }
  })

  const edges = {
    x0: Math.min(...centers.map(({ x }, i) => x - radii[i]!)),
    x1: Math.max(...centers.map(({ x }, i) => x + radii[i]!)),
    y0: Math.min(...centers.map(({ y }, i) => y - radii[i]!)),
    y1: Math.max(...centers.map(({ y }, i) => y + radii[i]!)),
  }

  const { x, y, zoom } = fitInto(box, edges, shortSide(box) / 16)

  return counts.flatMap((count, heap) =>
    range(count).map((i) => {
      const point = sunflower(i, zoom * 0.98)
      const center = centers[heap]!

      return {
        x: x + center.x * zoom + point.x,
        y: y + center.y * zoom + point.y,
        r: zoom * 0.72,
        heap,
      }
    }),
  )
}

function sunflower(i: number, step: number): Point {
  const radius = step * Math.sqrt(i + 0.5)
  const angle = i * GOLDEN_ANGLE
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
}
