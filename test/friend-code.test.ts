import { expect, test } from 'vitest'
import { type CardFacts, cardFacts } from '../src/reports/facts.ts'
import { duration } from '../src/shared/format.ts'
import { decode, encode } from '../src/shared/friend-code.ts'
import { versus } from '../src/shared/versus.ts'
import { REVIEW } from '../web/demo/review.ts'
import { sentences } from '../web/share/card.ts'

test('a code keeps the facts, and a changed code does not work', () => {
  const facts = cardFacts(REVIEW)

  const shown = (f?: CardFacts) =>
    f && [
      f.agent,
      f.conversations,
      f.type,
      f.fights,
      f.forgot,
      f.leftOnRead,
      sentences(f),
      versus(f, f),
    ]

  const code = encode(facts)

  for (const good of [
    code,
    `npx left-on-readme vs ${code}`,
    `https://example.com/#${code}`,
    `Are you worse?\n\nnpx left-on-readme vs ${code}\n\nThe last part is my score.`,
  ])
    expect(shown(decode(good))).toEqual(shown(facts))

  const empty: CardFacts = {
    agent: 'codex',
    conversations: 1,
    type: 'Just met',
    yourReply: undefined,
    agentReply: undefined,
    silence: undefined,
    fights: 0,
    forgot: 0,
    leftOnRead: 0,
  }

  expect(decode(encode(empty))).toEqual(empty)

  for (const bad of [
    '',
    '1',
    code.slice(0, -1),
    `${code}1`,
    `${code}.1`,
    `${code}; ls`,
    `x${code}`,
    code.replace(facts.agent, 'other'),
    encode({ ...facts, conversations: 0 }),
    encode({ ...facts, fights: 1e8 }),
  ])
    expect(decode(bad), bad).toBeUndefined()

  for (let i = 0; i < code.length; i++)
    expect(
      decode(`${code.slice(0, i)}${code[i] === '7' ? '8' : '7'}${code.slice(i + 1)}`),
    ).toBeUndefined()
})

test('a friend sees every time exactly as you see it', () => {
  const wrong: number[] = []

  const see = (ms: number) => {
    if (duration(decode(encode({ ...cardFacts(REVIEW), silence: ms }))!.silence!) !== duration(ms))
      wrong.push(ms)
  }

  for (let ms = 0; ms < 62_000; ms += 10) see(ms)

  for (const [unit, end] of [
    [3_000, 3_700_000],
    [180_000, 176_000_000],
    [4_320_000, 864_000_000],
  ] as const)
    for (let at = unit; at < end; at += unit) for (const off of [-1, 0, 1]) see(at + off)

  expect(wrong).toEqual([])
})
