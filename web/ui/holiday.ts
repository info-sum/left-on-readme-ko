export type Holiday = 'christmas' | 'new-year'

export const WISHES: Record<Holiday, string> = {
  christmas: 'Merry Christmas. ',
  'new-year': 'Happy New Year. ',
}

const DAYS: Record<string, Holiday> = { '12/25': 'christmas', '1/1': 'new-year' }

const losAngeles = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  month: 'numeric',
  day: 'numeric',
})

export const holidayOn = (now: Date): Holiday | undefined => DAYS[losAngeles.format(now)]

export function holiday(): Holiday | undefined {
  if (typeof HOLIDAY !== 'string') return holidayOn(new Date())
  return HOLIDAY === 'none' ? undefined : (HOLIDAY as Holiday)
}
