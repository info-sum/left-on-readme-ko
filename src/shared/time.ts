export const DAY_MS = 86_400_000

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export const SHORT_MONTHS = MONTHS.map((month) => month.slice(0, 3))

/**
 * The number of a calendar day in local time. Days with 23 or 25 hours,
 * at a clock change, count as one.
 */
export function dayNumber(at: number): number {
  const date = new Date(at)
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS
}

export const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
