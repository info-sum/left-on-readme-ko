import type { YearFacts } from '../../src/reports/facts.ts'
import {
  type Box,
  type Ctx,
  drawText,
  posterFont,
  posterSizeFor,
  splitLines,
} from '../drawing/canvas.ts'
import { drawLogo } from '../drawing/logo.ts'
import { ease, riseIn } from '../drawing/motion.ts'
import { drawCommand, SAFE_AREA, STORY } from '../share/poster.ts'
import { above, type Dot } from './dots.ts'
import { drawGround, drawPicture, restingDots } from './draw-scene.ts'
import { type YearShot, yearShots } from './year-shots.ts'

const { width: W, height: H } = STORY
const { top: TOP, bottom: BOTTOM, left: LEFT, width: WIDE } = SAFE_AREA
const RISE = 60
const SHORT_TITLE = 6

type Stage = { box: Box; dots: Dot[] }

export class YearVideo {
  readonly shots: YearShot[]
  private readonly facts: YearFacts

  /** The places of the dots do not change, so they are worked out once for each scene. */
  private readonly stages: Stage[] = []

  constructor(facts: YearFacts) {
    this.facts = facts
    this.shots = yearShots(facts)
  }

  draw = (ctx: Ctx, index: number, time: number) => {
    const shot = this.shots[index]!
    const before = this.shots[index - 1]
    const { dots, box } = this.stageOf(ctx, index)
    const colors = { before: before?.look.ground, now: shot.look.ground }

    drawGround(ctx, STORY, colors, { x: W / 2, y: H }, time)

    drawPicture(ctx, {
      facts: this.facts,
      box,
      picture: shot,
      from: before ? this.stageOf(ctx, index - 1).dots : above(dots, 260, 900),
      to: dots,
      time,
      float: Math.sin(time * 2.6) * 7,
    })

    drawWords(ctx, shot, time)

    if (shot.id === 'end') drawEnd(ctx, shot, time)
  }

  private stageOf(ctx: Ctx, index: number): Stage {
    this.stages[index] ??= this.makeStage(ctx, this.shots[index]!)
    return this.stages[index]
  }

  private makeStage(ctx: Ctx, shot: YearShot): Stage {
    const box = boxFor(shot, wordsEnd(ctx, shot))
    return { box, dots: restingDots(this.facts, box, shot) }
  }
}

function boxFor({ id, shape }: YearShot, textEnd: number): Box {
  const top = shape === 'digits' ? 760 : textEnd + 80
  const bottom = id === 'end' ? 1180 : BOTTOM + 60
  const edge = shape === 'busiest' || shape === 'ring' ? 60 : LEFT

  return { x: edge, y: top, w: W - 2 * edge, h: bottom - top }
}

function wordsEnd(ctx: Ctx, shot: YearShot): number {
  ctx.save()
  const end = drawWords(ctx, shot, -1)
  ctx.restore()

  return end
}

function drawWords(ctx: Ctx, { title, small, look }: YearShot, time: number): number {
  const color = look.paint.ink

  const drawSmall = (text: string, y: number, start: number, size: number, weight = 650) =>
    riseIn(ctx, time, start, RISE, () =>
      drawText(ctx, text, LEFT, y, { size, weight, color, width: WIDE }),
    )

  let y = TOP + 40

  if (title.before) {
    drawSmall(title.before, y, 0.05, 58)
    y += 30
  }

  const isShort = title.big.length <= SHORT_TITLE
  const size = isShort ? posterSizeFor(ctx, title.big, WIDE, 400) : 150
  const lines = isShort ? [title.big] : splitLines(ctx, title.big, WIDE, posterFont(size))

  for (const [i, line] of lines.entries()) {
    y += size * (i ? 0.95 : 0.8)
    liftLine(ctx, line, y, { size, color }, ease(time, 0.16 + i * 0.09, 0.7))
  }

  if (title.after) {
    y += 90
    drawSmall(title.after, y, 0.4, 68)
  }

  if (small) {
    y += title.after ? 74 : 96
    drawSmall(small, y, 0.55, 46, 500)
  }

  return y
}

function liftLine(
  ctx: Ctx,
  text: string,
  y: number,
  { size, color }: { size: number; color: string },
  lifted: number,
) {
  if (lifted === 0) return

  ctx.save()
  ctx.beginPath()
  ctx.rect(0, y - size * 0.86, W, size * 1.08)
  ctx.clip()
  drawText(ctx, text, LEFT - size * 0.03, y + (1 - lifted) * size, { size, color, isPoster: true })
  ctx.restore()
}

function drawEnd(ctx: Ctx, { look }: YearShot, time: number) {
  const { ink } = look.paint
  riseIn(ctx, time, 0.7, RISE, () => drawCommand(ctx, { ink, ground: look.ground, size: 52 }))
  riseIn(ctx, time, 0.85, RISE, () => drawLogo(ctx, LEFT, 1235, 520, ink))
}
