import type { Review } from '../../src/reports/review.ts'
import { labelOf } from '../../src/shared/labels.ts'

export const verdictOf = ({ status }: Review) => labelOf(status.type, 'you').replace("'", '’')

export const reasonFor = ({ status: { type, rule } }: Review) =>
  type === 'Just met' ? `We have ${rule}.` : `Why: ${rule}.`
