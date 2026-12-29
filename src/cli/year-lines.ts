import type { Year } from '../reports/year.ts'
import { present } from '../shared/collections.ts'
import { plural } from '../shared/format.ts'
import { MONTHS } from '../shared/time.ts'
import { sourceOf } from '../shared/year-source.ts'

export function yearLines(year: Year): string[] {
  const { prompts, active, streak, gap, months } = year
  const counts = months.map((month) => month.prompts)
  const busiest = counts.indexOf(Math.max(...counts))
  const longestBreak = gap ? ` Longest break: ${plural(gap.days, 'day')}.` : ''

  return present([
    `Your ${year.year}: ${plural(prompts, 'message')} on ${plural(active, 'day')}.`,
    `Busiest month: ${MONTHS[busiest]}, with ${plural(months[busiest]!.prompts, 'message')}.`,
    `Longest streak: ${plural(streak.days, 'day')}.${longestBreak}`,
    sourceOf(year),
  ])
}
