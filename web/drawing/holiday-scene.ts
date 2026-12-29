import type { Holiday } from '../ui/holiday.ts'
import { type Ctx, fillCircle, fixedRandom } from './canvas.ts'

export type HolidayScene = {
  day: Holiday
  width: number
  height: number
  top: number
  unit: number
  time: number
  isShort?: boolean
}

const COLORS = ['#e2345b', '#ffd84f', '#2f9e6b', '#3a7bd5', '#ff8a3d']
const CORD = '#1f3a2c'
const colorOf = (index: number) => COLORS[index % COLORS.length]!

export function drawHoliday(ctx: Ctx, scene: HolidayScene) {
  if (scene.day === 'new-year') drawConfetti(ctx, scene)
  drawGarland(ctx, scene)
}

function drawGarland(ctx: Ctx, { day, width, top, unit, time }: HolidayScene) {
  const bows = Math.max(2, Math.round(width / (unit * 58)))
  const bow = width / bows

  const heightAt = (x: number) => {
    const part = (x % bow) / bow
    return top + unit * 20 * part * (1 - part)
  }

  ctx.strokeStyle = CORD
  ctx.lineWidth = unit * 0.7
  ctx.beginPath()

  for (let x = 0; x <= width; x += unit * 2) ctx.lineTo(x, heightAt(x))

  ctx.stroke()

  for (let i = 0; i < bows * 5; i++) {
    const x = (i + 0.5) * (bow / 5)

    if (day === 'new-year') drawFlag(ctx, x, heightAt(x), unit, colorOf(i))
    else drawBulb(ctx, { x, y: heightAt(x), unit, color: colorOf(i), glow: glowOf(i, time) })
  }
}

const glowOf = (index: number, time: number) => 0.5 + 0.5 * Math.sin(time * 2.2 + (index % 3) * 2.1)

function drawFlag(ctx: Ctx, x: number, y: number, unit: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x - unit * 4, y)
  ctx.lineTo(x + unit * 4, y)
  ctx.lineTo(x, y + unit * 8)
  ctx.closePath()
  ctx.fill()
}

type Bulb = { x: number; y: number; unit: number; color: string; glow: number }

function drawBulb(ctx: Ctx, { x, y, unit, color, glow }: Bulb) {
  ctx.fillStyle = color
  ctx.globalAlpha = 0.28 * glow
  fillCircle(ctx, x, y + unit * 4, unit * 6)
  ctx.globalAlpha = 1
  ctx.fillStyle = CORD
  ctx.fillRect(x - unit, y, unit * 2, unit * 1.6)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(x, y + unit * 4, unit * 1.9, unit * 2.8, 0, 0, 7)
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.globalAlpha = 0.35 + 0.5 * glow
  ctx.beginPath()
  ctx.ellipse(x - unit * 0.6, y + unit * 3.2, unit * 0.5, unit * 1.1, 0.3, 0, 7)
  ctx.fill()
  ctx.globalAlpha = 1
}

function drawConfetti(ctx: Ctx, { width, height, unit, time, isShort }: HolidayScene) {
  const pieces = Math.min(130, Math.round((width * height) / (unit * unit * 2600)))
  const drop = height + unit * 20

  for (let i = 0; i < pieces; i++) {
    const speed = unit * 13 * (0.5 + fixedRandom(i) * 0.9)
    const fallen = fixedRandom(i + 900) * drop + time * speed
    if (isShort && fallen > drop) continue

    const sway = Math.sin(time * (0.5 + fixedRandom(i + 90) * 0.6) + i) * unit * 7
    const turn = time * (1 + fixedRandom(i + 40) * 2) + i

    ctx.save()
    ctx.translate(fixedRandom(i + 500) * width + sway, (fallen % drop) - unit * 10)
    ctx.rotate(turn)
    ctx.scale(1, Math.max(0.25, Math.abs(Math.cos(turn * 1.3))))
    ctx.fillStyle = colorOf(i)
    ctx.fillRect(-unit * 1.6, -unit, unit * 3.2, unit * 2)
    ctx.restore()
  }
}
