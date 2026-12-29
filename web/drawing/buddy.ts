import type { Type } from '../../src/shared/labels.ts'
import { type Holiday, holiday } from '../ui/holiday.ts'
import type { Ctx } from './canvas.ts'

export type Buddy = {
  type: Type
  x: number
  y: number
  scale: number
  body: string
  line: string
}

const WHITE = '#fff'
const PINK = '#f07a9b'
const RED = '#e2345b'
const YELLOW = '#ffd84f'

const BUBBLE =
  'M-108 -112 C-40 -126 58 -124 112 -108 C150 -96 158 -58 156 -6 C154 52 146 84 104 92 C50 102 2 98 -36 96 C-56 118 -86 136 -122 138 C-106 122 -100 106 -102 88 C-146 78 -156 46 -156 -8 C-156 -66 -146 -102 -108 -112 Z'

const SHEET =
  'M-108 -112 C-40 -126 58 -124 112 -108 C150 -96 158 -58 156 -6 C154 40 130 60 96 64 C70 68 58 92 22 92 C-8 92 -16 74 -40 82 C-70 92 -76 130 -140 142 C-118 118 -122 92 -128 70 C-150 50 -156 20 -156 -8 C-156 -66 -146 -102 -108 -112 Z'

export function drawBuddy(ctx: Ctx, { type, x, y, scale, body, line }: Buddy) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 11
  ctx.strokeStyle = line

  const pen = new Pen(ctx, body, line)
  pen.shape(type === 'Ghost' ? SHEET : BUBBLE, body)
  FACES[type](pen)

  const day = holiday()
  if (day) HATS[day](pen)
  ctx.restore()
}

class Pen {
  readonly body: string
  readonly line: string
  private readonly ctx: Ctx

  constructor(ctx: Ctx, body: string, line: string) {
    this.ctx = ctx
    this.body = body
    this.line = line
  }

  stroke(path: string) {
    this.ctx.stroke(new Path2D(path))
  }

  fill(path: string, color = this.line) {
    this.ctx.fillStyle = color
    this.ctx.fill(new Path2D(path))
  }

  shape(path: string, color: string) {
    this.fill(path, color)
    this.stroke(path)
  }

  dot(x: number, y: number, radius: number, color = this.line) {
    this.ctx.fillStyle = color
    this.ctx.beginPath()
    this.ctx.arc(x, y, radius, 0, 7)
    this.ctx.fill()
  }

  circle(x: number, y: number, radius: number) {
    this.ctx.beginPath()
    this.ctx.arc(x, y, radius, 0, 7)
    this.ctx.stroke()
  }

  eyes() {
    this.dot(-52, -14, 12)
    this.dot(56, -18, 12)
  }
}

const FACES: Record<Type, (pen: Pen) => void> = {
  'Sweet talker': (pen) => {
    pen.stroke('M-76 -8 Q-54 -38 -32 -8 M34 -10 Q56 -40 78 -10')
    pen.fill('M-34 24 Q4 76 42 22 Z')
    pen.dot(-98, 24, 16, PINK)
    pen.dot(104, 22, 16, PINK)
    pen.fill('M150 -132 C128 -166 172 -178 176 -150 C186 -176 226 -158 198 -128 L172 -102 Z', RED)
  },
  'Hot-headed': (pen) => {
    const puffs = [-1, 1].flatMap((side) => [
      { x: side * 186, y: -70, radius: 15 },
      { x: side * 214, y: -88, radius: 21 },
      { x: side * 246, y: -76, radius: 17 },
    ])

    for (const { x, y, radius } of puffs) pen.dot(x, y, radius + 5)
    for (const { x, y, radius } of puffs) pen.dot(x, y, radius - 5, WHITE)

    pen.stroke('M-80 -16 L-28 -16 M32 -20 L84 -20 M-84 -44 L-30 -40 M88 -48 L34 -44')
    pen.stroke('M-34 26 h78 v30 h-78 z')
    pen.stroke('M-8 26 L-8 56 M18 26 L18 56')
  },
  'Mixed signals': (pen) => {
    pen.dot(-52, -16, 34, WHITE)
    pen.dot(-46, -12, 13)
    pen.dot(58, -20, 15, WHITE)
    pen.dot(60, -20, 8)
    pen.stroke('M-46 44 Q-26 22 -6 44 T36 44 T62 34 M84 -66 Q102 -84 116 -62')
  },
  'Night owl': (pen) => {
    pen.dot(-52, -14, 38, WHITE)
    pen.dot(56, -18, 38, WHITE)
    pen.dot(-50, -4, 14)
    pen.dot(56, -8, 14)
    pen.fill('M-94 -14 A42 42 0 0 1 -10 -14 Z M14 -18 A42 42 0 0 1 98 -18 Z', pen.body)
    pen.stroke('M-94 -14 L-10 -14 M14 -18 L98 -18')
    pen.fill('M-10 40 Q4 26 18 40 Q20 66 4 66 Q-12 66 -10 40 Z')
  },
  'Broken record': (pen) => {
    pen.stroke(
      'M-52 -14 m-30 0 a30 30 0 1 1 30 30 a20 20 0 1 1 18 -28 M56 -18 m-30 0 a30 30 0 1 1 30 30 a20 20 0 1 1 18 -28',
    )

    pen.stroke('M-24 48 Q4 58 32 46')
  },
  Ghost: (pen) => {
    pen.dot(-52, -30, 20, WHITE)
    pen.dot(56, -34, 20, WHITE)
    pen.circle(-52, -30, 24)
    pen.circle(56, -34, 24)
    pen.dot(-40, -34, 9)
    pen.dot(68, -38, 9)

    for (const x of [-30, 2, 34]) pen.dot(x, 30, 8)
  },
  'Control freak': (pen) => {
    pen.stroke('M-86 -48 Q-54 -56 -28 -38 M30 -64 Q58 -84 90 -62')
    pen.eyes()
    pen.stroke('M-22 44 L38 34')

    const hand = 'M176 20 C170 -20 200 -36 214 -8 L222 48 C216 74 186 74 176 52 Z'
    pen.shape(hand, pen.body)
    pen.stroke('M196 -20 L196 -84')
  },
  'Dry texter': (pen) => pen.stroke('M-78 -14 L-30 -14 M32 -18 L80 -18 M-24 42 L30 40'),
  Oversharer: (pen) => {
    pen.stroke('M-76 -34 Q-54 -58 -32 -34 M34 -38 Q56 -62 78 -38')
    pen.fill('M-66 0 Q4 -14 74 -4 Q70 80 4 82 Q-62 80 -66 0 Z')
    pen.fill('M-34 60 Q2 34 40 58 Q24 78 4 78 Q-18 78 -34 60 Z', PINK)
  },
  'Low drama': (pen) => {
    pen.eyes()
    pen.stroke('M-22 36 Q6 52 34 34')
  },
  'Just met': (pen) => {
    pen.eyes()
    pen.stroke('M-30 24 Q4 64 40 22')
    pen.stroke('M168 -52 Q198 -80 196 -118 M200 -40 Q236 -66 240 -104')
  },
}

const HATS: Record<Holiday, (pen: Pen) => void> = {
  christmas: (pen) => {
    const hat =
      'M-90 -104 C-72 -158 -30 -184 24 -172 C58 -164 76 -146 82 -126 C58 -138 40 -134 28 -112 Z'
    const brim =
      'M-96 -124 C-58 -138 -10 -142 32 -138 C50 -136 50 -106 32 -106 C-10 -110 -52 -104 -86 -92 C-106 -88 -114 -116 -96 -124 Z'

    pen.shape(hat, '#d5303e')
    pen.shape(brim, WHITE)
    pen.dot(84, -122, 21)
    pen.dot(84, -122, 12, WHITE)
  },
  'new-year': (pen) => {
    const hat = 'M-88 -110 L-28 -176 L48 -120 C6 -102 -48 -96 -88 -110 Z'
    pen.fill(hat, '#1f9e8f')
    pen.fill('M-62 -138 L-47 -155 L22 -112 L-12 -105 Z', YELLOW)
    pen.stroke(hat)
    pen.dot(-28, -172, 17)
    pen.dot(-28, -172, 8, YELLOW)
  },
}
