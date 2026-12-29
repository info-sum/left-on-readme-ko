import type { YearFacts } from '../../../src/reports/facts.ts'
import type { Box } from '../../drawing/canvas.ts'
import { dateOf } from '../dates.ts'
import { type Circle, type Point, range } from './geometry.ts'

const THICK = 2
const LONG = 16
const GAP = 0.8
const ALL_MONTHS = 12 * (THICK + GAP) - GAP

/**
 * One column for each month, or one row when the space is tall. The days of one agent lie together.
 */
export function agentMonths(facts: YearFacts, box: Box) {
  const isTall = box.h > box.w * 1.15
  const width = isTall ? LONG : ALL_MONTHS
  const height = isTall ? ALL_MONTHS : LONG
  const step = Math.min(box.w / width, box.h / height)
  const left = box.x + (box.w - width * step) / 2
  const top = box.y + (box.h - height * step) / 2
  const bottom = top + LONG * step
  const startOf = (month: number) => month * (THICK + GAP) * step

  const dots: Circle[] = []

  for (const [month, days] of sortedDays(facts).entries()) {
    for (const [i, day] of days.entries()) {
      const across = startOf(month) + ((i % THICK) + 0.5) * step
      const along = (Math.floor(i / THICK) + 0.5) * step

      const point = isTall
        ? { x: left + along, y: top + across }
        : { x: left + across, y: bottom - along }

      dots[day] = { ...point, r: step * 0.43 }
    }
  }

  const labels = range(12).map((month): Point => {
    const middle = startOf(month) + (step * THICK) / 2
    return isTall ? { x: left, y: top + middle } : { x: left + middle, y: bottom }
  })

  return { dots, labels, isTall, step }
}

function sortedDays({ year, length, main }: YearFacts): number[][] {
  const months = range(12).map((): number[] => [])
  for (const day of range(length)) months[dateOf(year, day).getUTCMonth()]!.push(day)

  const order = (day: number) => (main[day]! < 0 ? Infinity : main[day]!)

  return months.map((days) => days.sort((a, b) => order(a) - order(b) || a - b))
}
