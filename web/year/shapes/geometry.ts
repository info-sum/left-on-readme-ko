import { sum } from '../../../src/shared/collections.ts'
import type { Box } from '../../drawing/canvas.ts'

export type Point = { x: number; y: number }
export type Circle = Point & { r: number }

export const FULL_TURN = Math.PI * 2
export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
export const ROW_HEIGHT = 0.866

export const range = (length: number) => Array.from({ length }, (_, i) => i)
export const centerOf = ({ x, y, w, h }: Box): Point => ({ x: x + w / 2, y: y + h / 2 })
export const shortSide = ({ w, h }: Box) => Math.min(w, h)

/** Splits a whole number by share, without losing any to rounding. */
export function split(total: number, shares: number[]): number[] {
  const whole = sum(shares) || 1
  const exact = shares.map((share) => (share / whole) * total)
  const parts = exact.map(Math.floor)
  const byRemainder = range(shares.length).sort((a, b) => (exact[b]! % 1) - (exact[a]! % 1))
  const missing = total - sum(parts)

  for (let i = 0; i < missing; i++) parts[byRemainder[i % byRemainder.length]!]!++

  return parts
}

export function fitInto(
  box: Box,
  { x0, x1, y0, y1 }: { x0: number; x1: number; y0: number; y1: number },
  maxZoom = Infinity,
) {
  const zoom = Math.min(box.w / (x1 - x0), box.h / (y1 - y0), maxZoom)
  const center = centerOf(box)

  return {
    zoom,
    x: center.x - ((x0 + x1) / 2) * zoom,
    y: center.y - ((y0 + y1) / 2) * zoom,
  }
}
