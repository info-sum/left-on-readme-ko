import type { YearFacts } from '../../src/reports/facts.ts'
import { count } from '../../src/shared/format.ts'
import { labelOf } from '../../src/shared/labels.ts'
import { drawBuddy } from '../drawing/buddy.ts'
import { type Ctx, drawText, posterFont } from '../drawing/canvas.ts'
import { CARD } from '../share/card.ts'
import { lineColor, MOODS } from '../ui/moods.ts'
import { COMMAND } from '../ui/project.ts'
import { drawDots } from './dots.ts'
import { lookOf } from './looks.ts'
import { drawMarks } from './shapes/marks.ts'
import { SHAPES } from './shapes/shapes.ts'
import { agentNames, peakHour } from './year-shots.ts'

const { width: W, height: H } = CARD
const EDGE = 72
const CALENDAR = { x: EDGE, y: 300, w: W - 2 * EDGE, h: 690 }
const COLUMN = CALENDAR.w / 2

export function drawYearCard(ctx: Ctx, facts: YearFacts) {
  const { year, type } = facts
  const { ground, paint } = lookOf(type)
  const color = paint.ink

  ctx.fillStyle = ground
  ctx.fillRect(0, 0, W, H)
  drawText(ctx, `My ${year}`, EDGE - 5, 178, { size: 168, isPoster: true, color })

  const { body } = MOODS[type]
  drawBuddy(ctx, { type, x: W - EDGE - 122, y: 162, scale: 0.7, body, line: lineColor(type) })

  const names = `with ${agentNames(facts)}`
  drawText(ctx, names, EDGE, 248, { size: 44, weight: 600, color, width: 640 })

  const props = { facts, box: CALENDAR, paint }
  drawDots(ctx, SHAPES.calendar(props))
  drawMarks(ctx, 'calendar', props)
  drawNumbers(ctx, facts, color)

  const y = H - 52
  drawText(ctx, `${labelOf(type, 'me')}.`, EDGE, y, { size: 40, weight: 600, color, width: 420 })
  drawText(ctx, COMMAND, W - EDGE, y, { size: 44, weight: 700, color, align: 'right' })
}

function drawNumbers(ctx: Ctx, { active, prompts, streak, hours }: YearFacts, color: string) {
  const numbers = [
    { number: count(active), name: active === 1 ? 'day' : 'days' },
    { number: count(prompts), name: prompts === 1 ? 'message' : 'messages' },
    { number: count(streak.days), name: streak.days === 1 ? 'day in a row' : 'days in a row' },
    { number: peakHour(hours), name: 'is my hour' },
  ]

  for (const [i, { number, name }] of numbers.entries()) {
    const x = EDGE + (i % 2) * (COLUMN + 12)
    const y = 1090 + Math.floor(i / 2) * 112

    ctx.font = posterFont(96)

    const { width } = ctx.measureText(number)

    drawText(ctx, number, x - 3, y, { size: 96, isPoster: true, color })

    const style = { size: 36, weight: 600, color, width: COLUMN - width - 30 }
    drawText(ctx, name, x + width + 18, y, style)
  }
}
