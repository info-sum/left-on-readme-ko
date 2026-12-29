import type { YearFacts } from '../../../src/reports/facts.ts'
import type { Box } from '../../drawing/canvas.ts'
import { dateOf } from '../dates.ts'
import { type Point, range } from './geometry.ts'

const GAP = { x: 1.1, y: 0.5 }
const LABEL = 1.25
const WEEKS = 6

const LAYOUTS = [
  { columns: 2, rows: 6 },
  { columns: 3, rows: 4 },
  { columns: 4, rows: 3 },
  { columns: 6, rows: 2 },
]

export type Calendar = {
  cell: number
  days: Point[]
  labels: Point[]
}

export function calendar({ year, length }: Pick<YearFacts, 'year' | 'length'>, box: Box): Calendar {
  const { columns, width, height, cell } = LAYOUTS.map((layout) => sizeOf(layout, box)).reduce(
    (best, next) => (next.cell > best.cell ? next : best),
  )

  const left = box.x + (box.w - width * cell) / 2
  const top = box.y + (box.h - height * cell) / 2

  const cornerOf = (month: number): Point => ({
    x: left + (month % columns) * (7 + GAP.x) * cell,
    y: top + Math.floor(month / columns) * (WEEKS + LABEL + GAP.y) * cell,
  })

  return {
    cell,
    days: range(length).map((day) => {
      const date = dateOf(year, day)
      const corner = cornerOf(date.getUTCMonth())
      const place = emptyDaysBefore(year, date.getUTCMonth()) + date.getUTCDate() - 1

      return {
        x: corner.x + ((place % 7) + 0.5) * cell,
        y: corner.y + (Math.floor(place / 7) + LABEL + 0.5) * cell,
      }
    }),
    labels: range(12).map((month) => ({
      x: cornerOf(month).x + cell * 0.12,
      y: cornerOf(month).y + cell * 0.85,
    })),
  }
}

function sizeOf({ columns, rows }: (typeof LAYOUTS)[number], box: Box) {
  const width = columns * 7 + (columns - 1) * GAP.x
  const height = rows * (WEEKS + LABEL) + (rows - 1) * GAP.y
  return { columns, width, height, cell: Math.min(box.w / width, box.h / height) }
}

const emptyDaysBefore = (year: number, month: number) =>
  (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7
