import type { Report } from '../../src/reports/review.ts'
import { yearOf } from '../../src/reports/year.ts'
import { at, YEAR } from './dates.ts'
import { demoReport } from './review.ts'
import { examplePrompts } from './year-history.ts'

export const demoYear = () => yearOf(examplePrompts(), [], at('2026-12-30T12:00'), YEAR)!

/**
 * The demo page. Its year gets the price from its bill, because the example has no saved sessions.
 */
export function demoWithYear(): Report {
  const report = demoReport()
  const { total, since } = report.bill!.all
  const price = { ...total, since }

  return { ...report, year: { ...demoYear(), price } }
}
