import type { Mirror } from '../../src/reports/mirror.ts'
import { readPageData } from '../ui/page-data.ts'

export type MirrorData = Mirror & {
  demo?: boolean
  failed: number
  skipped: number
  badLines: number
}

export const mirror = readPageData<MirrorData>()

const dateFormat = (year?: 'numeric') => {
  const options = { timeZone: mirror.zone, month: 'short', day: 'numeric', year } as const
  const format = new Intl.DateTimeFormat('en-US', options)
  return (at: number) => format.format(at)
}

export const dayOf = dateFormat()
export const dateOf = dateFormat('numeric')
