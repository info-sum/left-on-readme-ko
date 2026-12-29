import { expect, test } from 'vitest'
import { duration, large } from '../src/shared/format.ts'

test('durations never round up into a wrong unit', () => {
  const s = 1000
  const m = 60 * s
  const h = 60 * m

  expect(
    [5840, 59.4 * s, 59.6 * s, m, 59.9 * m, 59.96 * m, 47.9 * h, 48 * h, 265.5 * h].map(duration),
  ).toEqual([
    '5.8 seconds',
    '59 seconds',
    '1 minute',
    '1 minute',
    '59.9 minutes',
    '1 hour',
    '47.9 hours',
    '2 days',
    '11.1 days',
  ])
})

test('large numbers are short, and never "1000 million"', () => {
  expect([950, 999_999, 1e6, 12_340_000, 999_960_000, 4_401_400_934].map(large)).toEqual([
    '950',
    '999,999',
    '1 million',
    '12.3 million',
    '1 billion',
    '4.4 billion',
  ])
})
