const DAY_AND_MONTH = { day: 'numeric', month: 'long' } as const

/** A year counts its days from 0. UTC has no clock change, so each day has the same length. */
export const dateOf = (year: number, day: number) => new Date(Date.UTC(year, 0, 1 + day))

export const dayName = (
  year: number,
  day: number,
  options: Intl.DateTimeFormatOptions = DAY_AND_MONTH,
) => dateOf(year, day).toLocaleDateString('ko-KR', { ...options, timeZone: 'UTC' })

export const longDayName = (year: number, day: number) =>
  dayName(year, day, { ...DAY_AND_MONTH, weekday: 'long' })

export const stretchName = (year: number, { from, to }: { from: number; to: number }) =>
  `${dayName(year, from)}부터 ${dayName(year, to)}까지`

export const monthsName = (from: number, to: number) =>
  from === to ? `${from + 1}월` : `${from + 1}월부터 ${to + 1}월까지`
