import type { CardFacts } from '../reports/facts.ts'
import { AGENT_IDS, AGENTS, type Agent } from './agents.ts'
import { TYPE_NAMES } from './labels.ts'

/**
 * A friend code is the facts of a card in one word, for example codex-hot-headed-ifht2kp1o2c324.
 * It has only a-z, 0-9, and dashes, so it is safe in a terminal command and after the # of a link.
 */
export function encode(facts: CardFacts): string {
  const numbers = [
    packTime(facts.yourReply),
    packTime(facts.agentReply),
    packTime(facts.silence),
    facts.conversations,
    facts.fights,
    facts.forgot ?? 0,
    facts.leftOnRead,
  ]

  const code = `${facts.agent}-${slug(facts.type)}-${numbers.map(writeNumber).join('')}`

  return code + checkDigit(code)
}

const slug = (name: string) => name.toLowerCase().replaceAll(' ', '-')

const CODE = new RegExp(
  `(?:^|[#\\s])((${AGENT_IDS.join('|')})-(${TYPE_NAMES.map(slug).join('|')})-([0-9a-v]{8,60}))(?=\\s|$)`,
)

const MAX_NUMBER = 1e7

/**
 * Finds a code in a link, a command, or a whole message. It accepts only
 * known names and whole numbers.
 */
export function decode(text: string): CardFacts | undefined {
  const [, code, agentId, typeSlug, digits] = text.match(CODE) ?? []
  if (!code || !digits || checkDigit(code.slice(0, -1)) !== code.at(-1)) return

  const agent = agentId as Agent
  const type = TYPE_NAMES.find((name) => slug(name) === typeSlug)
  const numbers = readNumbers(digits.slice(0, -1))
  if (!type || numbers?.length !== 7 || numbers.some((number) => number > MAX_NUMBER)) return

  const [yourReply = 0, agentReply = 0, silence = 0, conversations = 0, ...counts] = numbers
  const [fights = 0, forgot = 0, leftOnRead = 0] = counts

  if (!conversations) return

  return {
    agent,
    conversations,
    type,
    yourReply: unpackTime(yourReply),
    agentReply: unpackTime(agentReply),
    silence: unpackTime(silence),
    fights,
    forgot: AGENTS[agent].logsForgetting ? forgot : undefined,
    leftOnRead,
  }
}

/** Each step is as fine as the text from `duration`, so a friend sees the same time as you. */
const TIME_STEPS = [
  { from: 0, size: 50 },
  { from: 59_500, size: 3_000 },
  { from: 3_597_000, size: 180_000 },
  { from: 172_620_000, size: 4_320_000 },
]

/**
 * One number for a time: 0 when there is none, and otherwise its step and how many sizes fit in it.
 */
function packTime(ms?: number): number {
  if (ms === undefined) return 0

  const step = TIME_STEPS.findLastIndex(({ from }) => ms >= from)
  return 1 + step + TIME_STEPS.length * Math.floor(ms / TIME_STEPS[step]!.size)
}

function unpackTime(packed: number): number | undefined {
  if (!packed) return undefined

  const { from, size } = TIME_STEPS[(packed - 1) % TIME_STEPS.length]!
  const sizes = Math.floor((packed - 1) / TIME_STEPS.length)

  return Math.max((sizes + 0.5) * size, from)
}

const DIGITS = '0123456789abcdefghijklmnopqrstuv'

/** The first 16 digits end a number. The other 16 say that it continues. */
const BASE = 16

function writeNumber(value: number): string {
  if (value < BASE) return DIGITS[value]!
  return DIGITS[BASE + (value % BASE)] + writeNumber(Math.floor(value / BASE))
}

function readNumbers(text: string): number[] | undefined {
  const numbers: number[] = []
  let value = 0
  let place = 1

  for (const character of text) {
    const digit = DIGITS.indexOf(character)
    value += (digit % BASE) * place

    if (digit >= BASE) {
      place *= BASE
      continue
    }

    numbers.push(value)
    value = 0
    place = 1
  }

  return place === 1 ? numbers : undefined
}

/** Finds typing mistakes. It does not prove that the numbers are true. */
function checkDigit(text: string): string {
  let hash = 7
  for (const character of text) hash = (hash * 33 + character.charCodeAt(0)) % 1_000_003
  return DIGITS[hash % DIGITS.length]!
}
