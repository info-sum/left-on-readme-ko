import { DAY_MS } from '../../../src/shared/time.ts'

/** The logs are counted in whole days, and a day has the same number in every time zone. */
const dayFormat = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options })
  return (day: number) => format.format(day * DAY_MS)
}

export const dayDate = dayFormat({ day: 'numeric', month: 'short', year: 'numeric' })
export const shortDay = dayFormat({ day: 'numeric', month: 'short' })
export const monthOf = dayFormat({ month: 'short' })
