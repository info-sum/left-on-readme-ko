import type { CardFacts } from '../../src/reports/facts.ts'
import { AGENTS } from '../../src/shared/agents.ts'
import { sum } from '../../src/shared/collections.ts'
import { duration } from '../../src/shared/format.ts'
import { drawBuddy } from '../drawing/buddy.ts'
import {
  type Ctx,
  drawText,
  fillPill,
  posterFont,
  posterSizeFor,
  splitLines,
} from '../drawing/canvas.ts'
import { drawHoliday } from '../drawing/holiday-scene.ts'
import { drawLogo } from '../drawing/logo.ts'
import { ease, pop, riseIn } from '../drawing/motion.ts'
import { holiday } from '../ui/holiday.ts'
import { isDark, lineColor, MOODS } from '../ui/moods.ts'
import { COMMAND_HEIGHT, drawCommand, SAFE_AREA, STORY } from './poster.ts'
import { type NumberScene, type Scene, scenesOf } from './story-scenes.ts'

const { width: W, height: H } = STORY
const { top: TOP, bottom: BOTTOM, left: LEFT, width: WIDE } = SAFE_AREA
const RISE = 90
const LINE_HEIGHT = 0.98
const LETTER_HEIGHT = 0.76

export function drawStory(ctx: Ctx, facts: CardFacts, index: number, time: number) {
  const scenes = scenesOf(facts)
  const scene = scenes[index]!
  const drawing = new SceneDrawing(ctx, facts, scene, time)
  const totalTime = sum(scenes.slice(0, index).map(({ seconds }) => seconds)) + time

  drawing.drawGround(totalTime)
  drawing.drawHeader()
  drawing.drawScene()
}

class SceneDrawing {
  private readonly ctx: Ctx
  private readonly facts: CardFacts
  private readonly scene: Scene
  private readonly time: number
  private readonly ground: string
  private readonly ink: string
  private readonly line: string

  constructor(ctx: Ctx, facts: CardFacts, scene: Scene, time: number) {
    this.ctx = ctx
    this.facts = facts
    this.scene = scene
    this.time = time

    const { ground, ink } = MOODS[facts.type]
    const isSwapped = scene.id === 'silence' || scene.id === 'read'

    this.ground = isSwapped ? ink : ground
    this.ink = isSwapped ? ground : ink
    this.line = isSwapped && !isDark(facts.type) ? '#1b1b1f' : lineColor(facts.type)
  }

  drawGround(totalTime: number) {
    this.ctx.fillStyle = this.ground
    this.ctx.fillRect(0, 0, W, H)

    const day = holiday()
    if (day) drawHoliday(this.ctx, { day, ...STORY, top: 150, unit: 8, time: totalTime })
  }

  drawHeader() {
    if (this.scene.id === 'end') return drawLogo(this.ctx, LEFT - 4, TOP - 90, 760, this.ink)

    const title = `Me and ${AGENTS[this.facts.agent].name}`
    const style = { size: 46, weight: 600, color: this.ink, width: WIDE }

    drawText(this.ctx, title, LEFT, TOP + 44, style)
  }

  drawScene() {
    const { scene } = this
    if ('times' in scene) this.drawTimes(scene.times)
    else if ('big' in scene) this.drawNumber(scene)
    else this.drawTitle(scene.say[0]!)
  }

  private drawTitle(title: string) {
    const { ctx, time, ink, ground } = this
    const isEnd = this.scene.id === 'end'
    const wordSizes = title.split(' ').map((word) => posterSizeFor(ctx, word, WIDE, 999))
    const size = Math.min(title.length > 30 ? 132 : 168, ...wordSizes)
    const lines = splitLines(ctx, title, WIDE, posterFont(size))

    for (const [i, line] of lines.entries()) {
      riseIn(ctx, time, 0.1 + i * 0.09, RISE, () =>
        drawText(ctx, line, LEFT, 500 + i * size * LINE_HEIGHT, {
          size,
          isPoster: true,
          color: ink,
          width: WIDE,
        }),
      )
    }

    const titleEnd = 500 + lines.length * size * LINE_HEIGHT
    const floor = isEnd ? BOTTOM - COMMAND_HEIGHT - 20 : BOTTOM - 20
    const scale = Math.min(1.95, (floor - titleEnd + 60) / (holiday() ? 350 : 292))
    const popped = pop(time, 0.45)

    if (popped > 0) {
      this.drawCharacter(
        W / 2 - 10,
        floor - 158 * scale + this.float(9),
        scale * Math.max(0.3, popped),
      )
    }

    if (isEnd) riseIn(ctx, time, 0.9, RISE, () => drawCommand(ctx, { ink, ground, size: 58 }))
  }

  private drawTimes(times: { label: string; ms: number }[]) {
    const { ctx, time, ink } = this
    const longest = Math.max(1, ...times.map(({ ms }) => ms))

    for (const [i, { label, ms }] of times.entries()) {
      const y = 520 + i * 520
      const start = 0.15 + i * 0.5
      const value = duration(ms)

      riseIn(ctx, time, start, RISE, () => {
        this.drawSmall(label, y)
        const size = posterSizeFor(ctx, value, WIDE, 230)
        drawText(ctx, value, LEFT, y + 60 + size * 0.8, { size, isPoster: true, color: ink })
      })

      const grown = ease(time, start + 0.25, 0.9)
      if (!grown) continue

      const width = Math.max(70, (ms / longest) * WIDE) * Math.max(0.08, grown)
      fillPill(ctx, { x: LEFT, y: y + 290, w: width, h: 70 }, ink)
    }
  }

  private drawNumber({ before, big, after }: NumberScene) {
    const { ctx, time, ink } = this
    const [number = '', ...unitWords] = big.split(' ')
    const unit = unitWords.join(' ')
    const numberSize = posterSizeFor(ctx, number, WIDE, 640)
    const unitSize = posterSizeFor(ctx, unit, WIDE, 250)
    const beforeY = 540
    const numberY = beforeY + 50 + numberSize * LETTER_HEIGHT
    const unitY = numberY + 50 + unitSize * LETTER_HEIGHT

    riseIn(ctx, time, 0.1, RISE, () => this.drawSmall(before, beforeY))

    const lifted = ease(time, 0.3, 0.7)

    if (lifted > 0) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, beforeY + 20, W, numberY - beforeY)
      ctx.clip()

      const y = numberY + (1 - lifted) * numberSize
      drawText(ctx, number, LEFT, y, { size: numberSize, isPoster: true, color: ink })
      ctx.restore()
    }

    riseIn(ctx, time, 0.6, RISE, () =>
      drawText(ctx, unit, LEFT, unitY, { size: unitSize, isPoster: true, color: ink }),
    )

    if (after) riseIn(ctx, time, 0.75, RISE, () => this.drawSmall(after, unitY + 110))

    this.drawCharacter(W - 340, H + 260 - 420 * pop(time, 0.8) + this.float(8), 1.9)
  }

  private drawSmall(text: string, y: number) {
    drawText(this.ctx, text, LEFT, y, { size: 58, weight: 600, color: this.ink, width: WIDE })
  }

  private drawCharacter(x: number, y: number, scale: number) {
    const { type } = this.facts
    drawBuddy(this.ctx, { type, x, y, scale, body: MOODS[type].body, line: this.line })
  }

  private float(distance: number) {
    return Math.sin(this.time * 2.6) * distance
  }
}
