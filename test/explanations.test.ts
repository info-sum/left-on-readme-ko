import { expect, test } from 'vitest'
import type { Question } from '../web/chat/bubbles.ts'
import { scriptFor, type View } from '../web/chat/script.tsx'
import { demoReport } from '../web/demo/review.ts'

/** These answers have no number of their own to explain. */
const WITHOUT_NUMBERS = ['older', 'next', 'friend', 'tease', 'about', 'story', 'pick']

const report = demoReport()

const questionsFor = (view: View): Question[] =>
  scriptFor({
    report,
    view,
    onWatch: () => {},
    onGo: () => {},
    onYear: () => {},
    onBill: () => {},
  })

test.each(['claude', 'codex', 'all'] as const)('every number in %s is explained', (view) => {
  const unexplained = questionsFor(view)
    .filter(({ method }) => !method)
    .map(({ id }) => id)

  expect(unexplained.filter((id) => !WITHOUT_NUMBERS.includes(id))).toEqual([])
})

test('the same question has the same explanation for every agent', () => {
  const codex = new Map(questionsFor('codex').map(({ id, method }) => [id, method]))

  for (const { id, method } of questionsFor('claude')) {
    if (codex.has(id)) expect(codex.get(id)).toBe(method)
  }
})
