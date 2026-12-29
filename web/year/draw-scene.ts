import type { YearFacts } from '../../src/reports/facts.ts'
import { drawBuddy } from '../drawing/buddy.ts'
import type { Box, Ctx, Size } from '../drawing/canvas.ts'
import { clamp, pop } from '../drawing/motion.ts'
import { bodyOn, lineColor } from '../ui/moods.ts'
import { between, type Dot, drawDots, type Extra, TRAVEL } from './dots.ts'
import type { Look } from './looks.ts'
import { drawMarks } from './shapes/marks.ts'
import { SHAPES, type Shape } from './shapes/shapes.ts'

export type Picture = { shape: Shape; look: Look; extra?: Extra }

const SPREAD_SECONDS = 0.7
export const SCENE_SECONDS = TRAVEL + 0.5

export const restingDots = (facts: YearFacts, box: Box, { shape, look, extra }: Picture) =>
  SHAPES[shape]({ facts, box, paint: look.paint, extra })

export function drawGround(
  ctx: Ctx,
  { width, height }: Size,
  colors: { before?: string; now: string },
  origin: { x: number; y: number },
  time: number,
) {
  const { before, now } = colors
  const part = clamp(time / SPREAD_SECONDS)
  const isSpreading = before !== undefined && before !== now && part < 1

  ctx.fillStyle = isSpreading ? before : now
  ctx.fillRect(0, 0, width, height)

  if (!isSpreading) return

  const farthest = Math.hypot(
    Math.max(origin.x, width - origin.x),
    Math.max(origin.y, height - origin.y),
  )

  ctx.fillStyle = now
  ctx.beginPath()
  ctx.arc(origin.x, origin.y, farthest * (1 - (1 - part) ** 3), 0, 7)
  ctx.fill()
}

type SceneProps = {
  facts: YearFacts
  box: Box
  picture: Picture
  from: Dot[]
  to: Dot[]
  time: number
  float?: number
}

export function drawPicture(ctx: Ctx, props: SceneProps) {
  const { facts, box, picture, from, to, time, float = 0 } = props
  const { shape, look, extra } = picture

  drawDots(ctx, between(from, to, time))

  const alpha = clamp((time - TRAVEL + 0.25) / 0.3)
  drawMarks(ctx, shape, { facts, box, paint: look.paint, extra }, alpha)

  if (shape !== 'ring') return

  const popped = pop(time, 0.35)
  if (popped <= 0) return

  const { type } = facts

  drawBuddy(ctx, {
    type,
    x: box.x + box.w / 2,
    y: box.y + box.h / 2 + float,
    scale: (Math.min(box.w, box.h) / 470) * Math.max(0.2, popped),
    body: bodyOn(look.ground, type),
    line: lineColor(type),
  })
}
