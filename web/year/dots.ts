import type { YearFacts } from '../../src/reports/facts.ts'
import { type Box, type Ctx, fixedRandom } from '../drawing/canvas.ts'
import { clamp } from '../drawing/motion.ts'
import type { Paint } from './looks.ts'
import { FULL_TURN } from './shapes/geometry.ts'

/**
 * A year is 365 dots, one for each day. The same dots stay on the screen in
 * every scene and only change places.
 * So a shape says where each dot rests, and `between` finds a moment on the way.
 */
export type Dot = {
  x: number
  y: number
  r: number
  color: string
  alpha: number
  isOpen?: boolean
}

export type Extra = {
  shares?: number[]
  word?: string
}

export type ShapeProps = { facts: YearFacts; box: Box; paint: Paint; extra?: Extra }

export const TRAVEL = 1.15
const LONGEST_WAIT = 0.4

function travelCurve(part: number): number {
  if (part <= 0) return 0
  if (part >= 1) return 1

  return 1 - Math.exp(-6.2 * part) * Math.cos(7.2 * part) * (1 - part)
}

export function between(from: Dot[], to: Dot[], time: number): Dot[] {
  if (time >= TRAVEL) return to

  return to.map((end, i) => {
    const start = from[i] ?? end
    const part = (time - fixedRandom(i) * LONGEST_WAIT) / (TRAVEL - LONGEST_WAIT)
    const moved = travelCurve(part)
    const faded = clamp(part * 1.6)

    // Dots leave on a small arc, so a crowd does not become one flat sheet.
    const bend = Math.sin(clamp(part) * Math.PI) * (fixedRandom(i + 700) - 0.5) * 0.35
    const dx = end.x - start.x
    const dy = end.y - start.y

    return {
      x: start.x + dx * moved - dy * bend,
      y: start.y + dy * moved + dx * bend,
      r: Math.max(0, start.r + (end.r - start.r) * moved),
      color: mixColors(start.color, end.color, faded),
      alpha: start.alpha + (end.alpha - start.alpha) * faded,
      isOpen: part > 0.5 ? end.isOpen : start.isOpen,
    }
  })
}

export const above = (dots: Dot[], spread: number, height: number): Dot[] =>
  dots.map((dot, i) => ({
    ...dot,
    x: dot.x + ((i * 53) % spread) - spread / 2,
    y: -40 - ((i * 97) % height),
    alpha: 0,
  }))

const channelsOf = (color: string) =>
  [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16))

function mixColors(from: string, to: string, part: number): string {
  if (from === to || part >= 1) return to

  const end = channelsOf(to)
  const mixed = channelsOf(from).map((value, i) => Math.round(value + (end[i]! - value) * part))

  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`
}

export function drawDots(ctx: Ctx, dots: Dot[]) {
  for (const { x, y, r, color, alpha, isOpen } of dots) {
    ctx.globalAlpha = alpha
    ctx.beginPath()

    if (isOpen) {
      const line = Math.max(1, r * 0.32)
      ctx.arc(x, y, Math.max(0.1, r - line / 2), 0, FULL_TURN)
      ctx.strokeStyle = color
      ctx.lineWidth = line
      ctx.stroke()
    } else {
      ctx.arc(x, y, r, 0, FULL_TURN)
      ctx.fillStyle = color
      ctx.fill()
    }
  }

  ctx.globalAlpha = 1
}
