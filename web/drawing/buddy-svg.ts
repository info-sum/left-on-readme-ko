import type { Type } from '../../src/shared/labels.ts'
import { lineColor, MOODS } from '../ui/moods.ts'
import { drawBuddy } from './buddy.ts'
import type { Ctx } from './canvas.ts'

const round = (value: number) => Math.round(value * 10) / 10

/** The build runs in Node.js, which has no Path2D. This one only remembers its text. */
class TextPath {
  readonly text: string

  constructor(text: string) {
    this.text = text
  }
}

/**
 * Writes SVG with the few canvas commands that `drawBuddy` uses, so the
 * character has one drawing and not two.
 */
class SvgContext {
  svg = ''
  strokeStyle = ''
  fillStyle = ''
  lineWidth = 1
  private path = ''

  save() {}

  restore() {}

  translate() {}

  scale() {}

  beginPath() {
    this.path = ''
  }

  arc(x: number, y: number, r: number) {
    const start = `M${round(x - r)} ${round(y)}`
    this.path += `${start}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
  }

  fill(path?: TextPath) {
    this.svg += `<path fill="${this.fillStyle}" d="${path?.text ?? this.path}"/>`
  }

  stroke(path?: TextPath) {
    this.svg += `<path fill="none" stroke="${this.strokeStyle}" stroke-width="${this.lineWidth}" stroke-linecap="round" stroke-linejoin="round" d="${path?.text ?? this.path}"/>`
  }
}

export function buddyShapes(type: Type, body = MOODS[type].body, line = lineColor(type)): string {
  globalThis.Path2D ??= TextPath as unknown as typeof Path2D

  const context = new SvgContext()
  drawBuddy(context as unknown as Ctx, { type, x: 0, y: 0, scale: 1, body, line })

  return context.svg
}
