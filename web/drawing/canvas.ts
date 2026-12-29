export type Ctx = CanvasRenderingContext2D
export type Size = { width: number; height: number }
export type Box = { x: number; y: number; w: number; h: number }

export const POSTER_FONT = '"Readme Squish"'
const SYSTEM_FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif'
const SMALLEST_TEXT = 12

export const posterFont = (size: number) => `900 ${size}px ${POSTER_FONT}`
export const systemFont = (size: number, weight: number) => `${weight} ${size}px ${SYSTEM_FONT}`

/** A canvas does not wait for a font, so wait for this before you draw. */
export const loadFonts = () => document.fonts.load(posterFont(40))

type TextStyle = {
  size: number
  color?: string
  weight?: number
  isPoster?: boolean
  align?: CanvasTextAlign

  /** Longer text becomes smaller until it fits. */
  width?: number
}

export function drawText(ctx: Ctx, text: string, x: number, y: number, style: TextStyle) {
  const { color, weight = 400, isPoster, align = 'left', width = Infinity } = style
  let { size } = style

  const setFont = () => {
    ctx.font = isPoster ? posterFont(size) : systemFont(size, weight)
  }

  setFont()

  while (size > SMALLEST_TEXT && ctx.measureText(text).width > width) {
    size -= 2
    setFont()
  }

  if (color) ctx.fillStyle = color

  ctx.textAlign = align
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(text, x, y)
}

export function posterSizeFor(ctx: Ctx, text: string, width: number, max: number): number {
  ctx.font = posterFont(100)
  return Math.min(max, Math.floor((width / ctx.measureText(text).width) * 100))
}

export function splitLines(ctx: Ctx, text: string, width: number, font: string): string[] {
  ctx.font = font

  const lines: string[] = []

  for (const word of text.split(' ')) {
    const longer = lines.length ? `${lines.at(-1)} ${word}` : word

    if (lines.length && ctx.measureText(longer).width <= width) lines[lines.length - 1] = longer
    else lines.push(word)
  }

  return lines
}

export function fillPill(ctx: Ctx, { x, y, w, h }: Box, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, h / 2)
  ctx.fill()
}

export function fillCircle(ctx: Ctx, x: number, y: number, radius: number) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, 2 * Math.PI)
  ctx.fill()
}

/**
 * Gives a canvas as many pixels as the screen shows, and not more. A big canvas that the browser
 * makes small has rough edges and costs more.
 */
export function fitToScreen(canvas: HTMLCanvasElement, size: Size): Ctx {
  const shown = (canvas.clientWidth || size.width) * devicePixelRatio
  const scale = Math.min(1, shown / size.width)

  canvas.width = Math.round(size.width * scale)
  canvas.height = Math.round(size.height * scale)

  const ctx = canvas.getContext('2d')!
  ctx.setTransform(scale, 0, 0, scale, 0, 0)

  return ctx
}

export function fixedRandom(seed: number): number {
  const value = Math.sin(seed * 91.7 + 4.1) * 43758.5453
  return value - Math.floor(value)
}
