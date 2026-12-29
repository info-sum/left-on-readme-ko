import type { YearFacts } from '../../../src/reports/facts.ts'
import { sum } from '../../../src/shared/collections.ts'
import { fixedRandom } from '../../drawing/canvas.ts'
import type { Dot, ShapeProps } from '../dots.ts'
import { agentMonths } from './agent-months.ts'
import { calendar } from './calendar.ts'
import { clock, onCircle } from './clock.ts'
import { digits } from './digits.ts'
import {
  centerOf,
  FULL_TURN,
  GOLDEN_ANGLE,
  ROW_HEIGHT,
  range,
  shortSide,
  split,
} from './geometry.ts'
import { heaps } from './heaps.ts'

const weightOf = ({ days, busiest }: YearFacts, day: number) =>
  days[day] ? 0.42 + 0.58 * Math.sqrt(days[day] / busiest.prompts) : 0.2

export const SHAPES = {
  digits: (props) => writtenDots(props, String(props.facts.year)),

  next: (props) =>
    writtenDots(props, String(props.facts.year + 1)).map((dot) => ({ ...dot, isOpen: true })),

  word: (props) =>
    writtenDots(props, props.extra?.word ?? '').map((dot) => ({ ...dot, r: dot.r * 0.84 })),

  calendar: ({ facts, box, paint }) => {
    const { cell, days } = calendar(facts, box)

    return days.map((point, day) => ({
      ...point,
      r: cell * 0.47 * weightOf(facts, day),
      color: paint.ink,
      alpha: calendarAlpha(facts, day),
    }))
  },

  streak: (props) => markedDays(props, props.facts.streak),

  gap: (props) =>
    markedDays(props, props.facts.gap).map((dot) => ({
      ...dot,
      isOpen: dot.color === props.paint.accent,
    })),

  page: textPage,

  busiest: ({ facts, box, paint }) => {
    const { length, busiest } = facts
    const size = shortSide(box)
    const center = centerOf(box)
    const big = size * 0.27
    const nearest = big + size * 0.05
    const growth = (size * 0.5 - nearest) / (Math.sqrt(length + 90) - Math.sqrt(90))

    return range(length).map((day) => {
      if (day === busiest.day) return { ...center, r: big, color: paint.accent, alpha: 1 }

      const place = day < busiest.day ? day : day - 1
      const radius = nearest + growth * (Math.sqrt(place + 90) - Math.sqrt(90))

      return {
        x: center.x + Math.cos(place * GOLDEN_ANGLE) * radius,
        y: center.y + Math.sin(place * GOLDEN_ANGLE) * radius,
        r: size * 0.0145 * (0.35 + weightOf(facts, day)),
        color: paint.ink,
        alpha: facts.days[day] ? 1 : 0.35,
      }
    })
  },

  clock: ({ facts, box, paint }) =>
    clock(facts, box).dots.map(({ hour, ...dot }) => ({
      ...dot,
      color: hour < 5 ? paint.accent : paint.ink,
      alpha: 1,
    })),

  agents: ({ facts, box, paint }) =>
    agentMonths(facts, box).dots.map((dot, day) => {
      const agent = facts.main[day]!
      if (agent < 0) return { ...dot, r: dot.r * 0.45, color: paint.ink, alpha: 0.35 }

      return { ...dot, color: paint.agents[agent % paint.agents.length]!, alpha: 1 }
    }),

  share: ({ facts, box, paint, extra }) => {
    const { length } = facts
    const { shares = [] } = extra ?? {}
    const columns = Math.round(Math.sqrt((length * box.w) / box.h))
    const rows = Math.ceil(length / columns)
    const step = Math.min(box.w / columns, box.h / rows)
    const center = centerOf(box)
    const left = center.x - (columns * step) / 2
    const top = center.y - (rows * step) / 2
    const rest = Math.max(0, 1 - sum(shares))
    const [first = 0, second = 0] = split(length, [...shares, rest]).slice(0, -1)
    const marked = first + second

    return range(length).map((i) => ({
      x: left + ((i % columns) + 0.5) * step,
      y: top + (Math.floor(i / columns) + 0.5) * step,
      r: step * (i < marked ? 0.46 : 0.2),
      color: i < first ? paint.accent : paint.ink,
      alpha: i < marked ? 1 : 0.35,
    }))
  },

  folders: ({ facts, box, paint, extra }) =>
    heaps(facts.length, extra?.shares ?? [1], box).map(({ heap, ...dot }) => ({
      ...dot,
      color: heap ? paint.ink : paint.accent,
      alpha: 1,
    })),

  /** A triangle, from the floor up, so the first days carry the last ones. */
  pile: ({ facts: { length }, box, paint }) => {
    const rows = Math.ceil((Math.sqrt(8 * length + 1) - 1) / 2)
    const step = Math.min(box.w / rows, box.h / (rows * ROW_HEIGHT))
    const center = centerOf(box)
    const floor = center.y + (rows * step * ROW_HEIGHT) / 2

    const dots = range(rows).flatMap((row) => {
      const inRow = rows - row

      return range(inRow).map((i) => ({
        x: center.x + (i - (inRow - 1) / 2) * step,
        y: floor - (row + 0.5) * step * ROW_HEIGHT,
        r: step * 0.46,
        color: paint.ink,
        alpha: 1,
      }))
    })

    return dots.slice(0, length)
  },

  ring: ({ facts, box, paint }) => {
    const size = shortSide(box)
    const center = centerOf(box)

    return range(facts.length).map((day) => {
      const group = Math.floor(day / 5)
      const rest = day % 5
      const isInner = rest < 2

      const inRing = isInner
        ? Math.ceil((facts.length * 2) / 5)
        : Math.floor((facts.length * 3) / 5)

      const place = isInner ? group * 2 + rest : group * 3 + rest - 2
      const zigzag = (place % 2) * size * 0.018
      const point = onCircle((place / inRing) * FULL_TURN, size * (isInner ? 0.42 : 0.47) + zigzag)

      return {
        x: center.x + point.x,
        y: center.y + point.y,
        r: size * 0.009 * (0.5 + weightOf(facts, day)),
        color: isInner ? paint.accent : paint.ink,
        alpha: 1,
      }
    })
  },
} satisfies Record<string, (props: ShapeProps) => Dot[]>

export type Shape = keyof typeof SHAPES

const writtenDots = ({ facts, box, paint }: ShapeProps, text: string): Dot[] =>
  digits(text, facts.length, box).map((dot) => ({ ...dot, color: paint.ink, alpha: 1 }))

/** A day that is still to come is paler than a day without messages. */
function calendarAlpha({ days, today }: YearFacts, day: number): number {
  if (days[day]) return 1
  return day > today ? 0.14 : 0.3
}

/** A calendar where only some days in a row stand out. */
function markedDays(
  { facts, box, paint }: ShapeProps,
  marked?: { from: number; to: number },
): Dot[] {
  const { cell, days } = calendar(facts, box)

  return days.map((point, day) => {
    const isMarked = !!marked && day >= marked.from && day <= marked.to
    if (isMarked) return { ...point, r: cell * 0.47, color: paint.accent, alpha: 1 }

    return {
      ...point,
      r: cell * 0.47 * weightOf(facts, day),
      color: paint.ink,
      alpha: facts.days[day] ? 0.3 : 0.16,
    }
  })
}

function textPage({ facts: { length }, box, paint }: ShapeProps): Dot[] {
  const rows = Math.max(12, Math.round(Math.sqrt((length * 1.25 * box.h) / box.w / 0.62)))
  const step = box.h / rows
  const columns = Math.floor(box.w / (step * 0.62))
  const lineEnd = (row: number) =>
    row % 6 === 5 ? columns * 0.45 : columns - Math.floor(fixedRandom(row) * columns * 0.16)

  const dots: Dot[] = []

  for (let row = 0; dots.length < length; row++) {
    let lettersLeft = 3

    for (let column = 0; column < lineEnd(row) && dots.length < length; column++) {
      if (lettersLeft === 0) {
        lettersLeft = 2 + Math.floor(fixedRandom(row * 40 + column) * 7)
        continue
      }

      lettersLeft--

      dots.push({
        x: box.x + (column + 0.5) * step * 0.62,
        y: box.y + (row + 0.5) * step,
        r: step * 0.25,
        color: paint.ink,
        alpha: 1,
      })
    }
  }

  const end = dots.at(-1)!.y + step * 0.5
  const shrink = Math.min(1, box.h / (end - box.y))
  const down = Math.max(0, (box.y + box.h - end) / 2)

  return dots.map((dot) => ({
    ...dot,
    y: box.y + (dot.y - box.y) * shrink + down,
    r: dot.r * shrink,
  }))
}
