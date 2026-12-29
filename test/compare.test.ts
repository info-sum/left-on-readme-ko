import { expect, test } from 'vitest'
import type { Review } from '../src/reports/review.ts'
import { mostUsed, ranksFor } from '../web/chat/answers/compare.tsx'
import { compareWaits } from '../web/chat/answers/findings.tsx'
import { findOpenChats } from '../web/chat/answers/inbox.tsx'
import { REVIEW } from '../web/demo/review.ts'

test('open chats mix agents by date and search only the selected kind', () => {
  const codex = {
    ...REVIEW,
    agent: 'codex' as const,
    unanswered: [],
    walkedOut: [{ ...REVIEW.walkedOut[0]!, agent: 'codex' as const }],
  }

  const reviews = [{ ...REVIEW, walkedOut: [] }, codex]

  expect(findOpenChats(reviews, 'All', '').map((m) => m.project)).toEqual([
    'portfolio',
    'snake-game',
    'todo-app-final-v3',
  ])

  expect(findOpenChats(reviews, 'Stops', ' CODEX ').map((m) => m.project)).toEqual(['snake-game'])
  expect(findOpenChats(reviews, 'Questions', 'founder')).toEqual([])

  expect(findOpenChats(reviews, 'Questions', 'LOGIN').map((m) => m.project)).toEqual([
    'todo-app-final-v3',
  ])

  expect(findOpenChats(reviews, 'All', 'folio')).toHaveLength(1)
})

test('wait ratios do not divide by a displayed zero', () => {
  expect(compareWaits(3000, 0)).toContain('no useful ratio')
  expect(compareWaits(49, 3000)).toContain('no useful ratio')
  expect(compareWaits(1000, 1900)).toBe('I take about 1.9 times as long.')
  expect(compareWaits(2000, 500)).toBe('You take about 4 times as long.')
})

const of = (
  agent: Review['agent'],
  messages: number,
  nice: number,
  swear = 0,
  more: Partial<Review> = {},
): Review => ({
  ...REVIEW,
  agent,
  ...more,
  style: { ...REVIEW.style, messages, counts: { nice, swear, confused: 0 } },
})

test('the headline is the agent with the most conversations, and it shows a tie', () => {
  const title = (...counts: number[]) =>
    mostUsed(
      counts.map((conversations, i) =>
        of((['claude', 'codex', 'gemini'] as const)[i]!, 200, 0, 0, { conversations }),
      ),
    )

  expect(title(18, 22, 3)).toBe('You use Codex the most')
  expect(title(9, 9, 3)).toBe('You use Claude Code and Codex the most')
  expect(title(9, 9)).toBe('You use all your agents equally')
})

test('each ranking uses its own number', () => {
  const ranks = ranksFor([
    of('claude', 200, 10, 2, {
      conversations: 20,
      fights: { ...REVIEW.fights, stopped: 5, refused: 90 },
    }),
    of('codex', 19, 19, 0, {
      conversations: 40,
      fights: { ...REVIEW.fights, stopped: 5, refused: 0 },
      you: { count: 2, values: [1000, 61_000] },
    }),
    of('gemini', 50, 0),
  ])

  const show = (ask: string, r: Review) => ranks.find((x) => x.ask === ask)!.show(r)

  const [claude, codex, gemini] = [
    of('claude', 200, 10, 2, { conversations: 20, fights: { ...REVIEW.fights, stopped: 5 } }),
    of('codex', 19, 19, 0, { you: { count: 2, values: [1000, 61_000] } }),
    of('gemini', 50, 0),
  ]

  expect(show('Who do I stop most?', claude)).toBe('2.5')
  expect(show('Who hears please or thanks?', claude)).toBe('5%')
  expect(show('Who hears please or thanks?', codex)).toBe('Too few messages')
  expect(show('Who hears the swear words?', claude)).toBe('1%')
  expect(show('Who do I keep waiting?', codex)).toBe('1 second, 1 minute')
  expect(show('Whose chats got too long?', gemini)).toBe('Not in its log')
})
