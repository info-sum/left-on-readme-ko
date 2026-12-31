const SHORT_MONTHS = Array.from({ length: 12 }, (_, i) => `${i + 1}월`)

import { type Ctx, fillCircle, posterFont, systemFont } from '../../drawing/canvas.ts'
import { dateOf } from '../dates.ts'
import type { ShapeProps } from '../dots.ts'
import { agentMonths } from './agent-months.ts'
import { calendar } from './calendar.ts'
import { angleOf, clock, onCircle } from './clock.ts'
import { centerOf, range, shortSide } from './geometry.ts'
import type { Shape } from './shapes.ts'

type DrawMarks = (ctx: Ctx, props: ShapeProps) => void

/** The few words that a shape needs, for example the names of the months. */
const MARKS: Partial<Record<Shape, DrawMarks>> = {
  calendar: drawMonthNames,
  streak: drawMonthNames,
  gap: drawMonthNames,

  clock: (ctx, { facts, box }) => {
    const { center, inner } = clock(facts, box)

    // A mark for each hour, so an hour without messages is still there.
    for (const hour of range(24)) {
      const { x, y } = onCircle(angleOf(hour), inner * 0.93)
      fillCircle(ctx, center.x + x, center.y + y, inner * 0.02)
    }

    const middle = inner * 0.67
    const size = inner * 0.2

    drawLabel(ctx, '00', center.x, center.y - middle, size)
    drawLabel(ctx, '06', center.x + middle, center.y, size)
    drawLabel(ctx, '12', center.x, center.y + middle, size)
    drawLabel(ctx, '18', center.x - middle, center.y, size)
  },

  agents: (ctx, { facts, box }) => {
    const { labels, isTall, step } = agentMonths(facts, box)
    const size = Math.max(10, step * 0.62)

    for (const [month, { x, y }] of labels.entries()) {
      const name = SHORT_MONTHS[month]!

      if (isTall) drawLabel(ctx, name, x - step * 0.35, y, size, 'right')
      else drawLabel(ctx, String(month + 1), x, y + step * 0.8, size)
    }
  },

  busiest: (ctx, { facts, box, paint }) => {
    const date = dateOf(facts.year, facts.busiest.day)
    const size = shortSide(box)
    const { x, y } = centerOf(box)

    ctx.fillStyle = paint.accent.startsWith('#fff') ? paint.ink : '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = posterFont(size * 0.26)
    ctx.fillText(String(date.getUTCDate()), x, y)
    drawLabel(ctx, SHORT_MONTHS[date.getUTCMonth()]!, x, y + size * 0.165, size * 0.05)
  },
}

export function drawMarks(ctx: Ctx, shape: Shape, props: ShapeProps, alpha = 1) {
  if (alpha <= 0) return

  ctx.globalAlpha = alpha
  ctx.fillStyle = props.paint.ink
  MARKS[shape]?.(ctx, props)
  ctx.globalAlpha = 1
}

function drawMonthNames(ctx: Ctx, { facts, box }: ShapeProps) {
  const { cell, labels } = calendar(facts, box)
  const size = Math.max(9, cell * 0.82)

  for (const [month, { x, y }] of labels.entries()) {
    drawLabel(ctx, SHORT_MONTHS[month]!, x, y - cell * 0.1, size, 'left')
  }
}

/** Text around a point. `drawText` puts it on a line instead. */
function drawLabel(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  size: number,
  align: CanvasTextAlign = 'center',
) {
  ctx.font = systemFont(size, 650)
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, y)
}
