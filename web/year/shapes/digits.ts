import { type Box, POSTER_FONT, posterFont } from '../../drawing/canvas.ts'
import { type Circle, type Point, ROW_HEIGHT, range } from './geometry.ts'

const WIDTH = 600
const HEIGHT = 300
const WIDEST_STEP = 24
const NARROWEST_STEP = 3

/** Finding the dots is slow, and the same text comes back in each frame that draws it. */
const known = new Map<string, Circle[]>()

export function digits(text: string, dots: number, box: Box): Circle[] {
  const key = `${text}|${dots}|${document.fonts.check(`900 40px ${POSTER_FONT}`)}`
  const points = known.get(key) ?? findDots(text, dots)

  known.set(key, points)

  const zoom = Math.min(box.w / WIDTH, box.h / HEIGHT)
  const left = box.x + (box.w - WIDTH * zoom) / 2
  const top = box.y + (box.h - HEIGHT * zoom) / 2

  return points.map(({ x, y, r }) => ({ x: left + x * zoom, y: top + y * zoom, r: r * zoom }))
}

function findDots(text: string, dots: number): Circle[] {
  const isInside = drawLetters(text)
  let step = WIDEST_STEP
  let grid = gridInside(step, isInside)

  while (step > NARROWEST_STEP && grid.length < dots) {
    step -= 0.1
    grid = gridInside(step, isInside)
  }

  return range(dots).map((i) => ({
    ...grid[Math.floor((i * grid.length) / dots)]!,
    r: step * 0.45,
  }))
}

function drawLetters(text: string): (point: Point) => boolean {
  const canvas = document.createElement('canvas')
  Object.assign(canvas, { width: WIDTH, height: HEIGHT })

  const ctx = canvas.getContext('2d', { willReadFrequently: true })!

  const measure = (size: number) => {
    ctx.font = posterFont(size)
    const { width, actualBoundingBoxAscent, actualBoundingBoxDescent } = ctx.measureText(text)
    return { width, ascent: actualBoundingBoxAscent, descent: actualBoundingBoxDescent }
  }

  const { width, ascent, descent } = measure(100)
  const fitted = measure(100 * Math.min(WIDTH / width, HEIGHT / (ascent + descent)))
  const x = (WIDTH - fitted.width) / 2
  const y = (HEIGHT + fitted.ascent - fitted.descent) / 2

  ctx.fillText(text, x, y)

  const { data } = ctx.getImageData(0, 0, WIDTH, HEIGHT)
  const alphaAt = (point: Point) =>
    data[(Math.floor(point.y) * WIDTH + Math.floor(point.x)) * 4 + 3]!

  return (point) => alphaAt(point) > 127
}

/** Every second row is moved by half a step, so the dots lie as close as possible. */
function gridInside(step: number, isInside: (point: Point) => boolean): Point[] {
  const points: Point[] = []

  for (let row = 0, y = step / 2; y < HEIGHT; row++, y += step * ROW_HEIGHT) {
    for (let x = row % 2 ? step : step / 2; x < WIDTH; x += step) {
      if (isInside({ x, y })) points.push({ x, y })
    }
  }

  return points
}
