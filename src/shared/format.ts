const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** "1,234" */
export const count = (value: number) => value.toLocaleString('en-GB')

/** "1 fight", "2 fights" */
export const plural = (value: number, one: string, many = `${one}s`) =>
  `${count(value)} ${value === 1 ? one : many}`

/** 4,401,400,934 is hard to read, so a large number is "4.4 billion". */
export function large(value: number): string {
  if (value < 1e6) return count(value)

  const short = (size: number) => (value / size).toFixed(1).replace('.0', '')
  return value < 999.95e6 ? `${short(1e6)} million` : `${short(1e9)} billion`
}

/** "$4,348", and "$12.34" for a small amount. */
export function money(usd: number): string {
  if (usd > 0 && usd < 0.01) return 'under $0.01'

  const digits = usd < 100 ? 2 : 0
  return `$${usd.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

/** "$4,348", or "$4,348+" when some of the tokens have no known price. */
export const price = ({ usd, tokens, priced }: { usd: number; tokens: number; priced: number }) =>
  priced < tokens ? `${money(usd)}+` : money(usd)

/** "12.5%" */
export const percent = (part: number, whole: number) =>
  `${Math.round((part / Math.max(1, whole)) * 1000) / 10}%`

/** "09:00" */
export const hourName = (hour: number) => `${String(hour % 24).padStart(2, '0')}:00`

const oneDecimal = (value: number) => Math.round(value * 10) / 10
const withUnit = (value: number, unit: string) => `${value} ${unit}${value === 1 ? '' : 's'}`

/** "4.2 seconds", "3 minutes". Each limit is where the next unit is easier to read. */
export function duration(ms: number): string {
  if (ms < 10 * SECOND) return withUnit(oneDecimal(ms / SECOND), 'second')
  if (ms < 59.5 * SECOND) return withUnit(Math.round(ms / SECOND), 'second')
  if (ms < 59.95 * MINUTE) return withUnit(oneDecimal(ms / MINUTE), 'minute')
  if (ms < 47.95 * HOUR) return withUnit(oneDecimal(ms / HOUR), 'hour')

  return withUnit(oneDecimal(ms / DAY), 'day')
}

const dateFormat = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-GB', options)
  return (at: number) => format.format(at)
}

const DAY_AND_YEAR = { day: 'numeric', year: 'numeric' } as const
const TIME = { hour: '2-digit', minute: '2-digit' } as const

/** "3 March 2026" */
export const date = dateFormat({ ...DAY_AND_YEAR, month: 'long' })

/** "3 Mar 2026" */
export const shortDate = dateFormat({ ...DAY_AND_YEAR, month: 'short' })

/** "3 Mar to 9 Apr 2026", or with both years when they differ. */
export function dateRange({ since, until }: { since: number; until: number }): string {
  const [from, to] = [shortDate(since), shortDate(until)]
  if (from === to) return to

  const year = to.slice(-5)

  return `${from.endsWith(year) ? from.slice(0, -5) : from} to ${to}`
}

/** "3 Mar 2026, 14:05" */
export const moment = dateFormat({ ...DAY_AND_YEAR, month: 'short', ...TIME })

/** "14:05" */
export const clock = dateFormat(TIME)
