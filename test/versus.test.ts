import { expect, test } from 'vitest'
import type { CardFacts } from '../src/reports/facts.ts'
import { verdict, versus } from '../src/shared/versus.ts'

const MINUTE = 60_000

const me: CardFacts = {
  agent: 'claude',
  conversations: 40,
  type: 'Ghost',
  yourReply: 7 * MINUTE,
  agentReply: 1,
  silence: 9 * MINUTE,
  fights: 18,
  forgot: 0,
  leftOnRead: 2,
}

test('counts are compared for 10 conversations, not as totals', () => {
  const rounds = versus(me, { ...me, conversations: 400 })
  expect(rounds.map((r) => r.worse)).toEqual(['tie', 'tie', 'you', 'you'])
  expect(rounds[2]).toMatchObject({ you: '4.5', friend: '0.5' })
  expect(verdict(rounds)).toBe("You're the worse partner")
})

test('values that look equal are a tie', () => {
  expect(versus(me, { ...me, yourReply: 7 * MINUTE + 1 })[0]!.worse).toBe('tie')
})

test('fights with different agents and missing values are left out', () => {
  expect(versus(me, { ...me, agent: 'codex', silence: undefined }).map((r) => r.title)).toEqual([
    'Typical reply',
    'Unanswered questions in 10 conversations',
  ])
})

test('the friend can lose, and equal scores are a tie', () => {
  expect(verdict(versus(me, { ...me, yourReply: 90 * MINUTE }))).toBe(
    'Your friend is the worse partner',
  )

  expect(verdict(versus(me, me))).toContain('tie')
})
