import { MONTHS } from '../../src/shared/time.ts'

const DAY_AND_MONTH = { day: 'numeric', month: 'long' } as const

/** A year counts its days from 0. UTC has no clock change, so each day has the same length. */
export const dateOf = (year: number, day: number) => new Date(Date.UTC(year, 0, 1 + day))

export const dayName = (
  year: number,
  day: number,
  options: Intl.DateTimeFormatOptions = DAY_AND_MONTH,
) => dateOf(year, day).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' })

export const longDayName = (year: number, day: number) =>
  dayName(year, day, { ...DAY_AND_MONTH, weekday: 'long' })

export const stretchName = (year: number, { from, to }: { from: number; to: number }) =>
  `${dayName(year, from)} to ${dayName(year, to)}`

export const monthsName = (from: number, to: number) =>
  from === to ? MONTHS[from]! : `${MONTHS[from]} to ${MONTHS[to]}`
