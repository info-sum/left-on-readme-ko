import { type Count, firstTime, increment, ranked } from '../shared/collections.ts'
import { humanMessages, isReadable, messageKey } from '../shared/sessions.ts'
import type { HumanEvent, Ref, Session } from '../shared/types.ts'

/** Longer messages usually contain pasted text, so the word counts skip them. */
export const MAX_WORD_COUNT_LENGTH = 2000
export const MAX_REPEATED_LENGTH = 40

/** The page shows these lists. Each message counts once per list. */
export const WORDS = {
  nice: ['please', 'pls', 'plz', 'thanks', 'thank you', 'thx', 'ty'],
  swear: [
    'wtf',
    'ffs',
    'fuck',
    'fucks',
    'fucker',
    'fucking',
    'fuckin',
    'fucked',
    'motherfucker',
    'motherfucking',
    'shit',
    'shitty',
    'bullshit',
    'crap',
    'bastard',
    'asshole',
    'dumbass',
    'damn',
    'goddamn',
    'stupid',
    'idiot',
    'idiotic',
  ],
  confused: [
    "i don't understand",
    'i do not understand',
    "i still don't understand",
    "i really don't understand",
    "i don't really understand",
    "i didn't understand",
    "i don't get it",
    "i don't follow",
    "i'm confused",
    'what do you mean',
  ],
} as const

export type WordList = keyof typeof WORDS

const WORD_LISTS = Object.keys(WORDS) as WordList[]

/** Part of an address, a file, or a name in code, such as "api.example.wtf" or "please-wait". */
const NOT_BEFORE = '(?<![\\p{L}\\p{N}]|[\\p{L}\\p{N}][./@_-])'
const NOT_AFTER = '(?![\\p{L}\\p{N}]|[./@_-][\\p{L}\\p{N}])'

const patternFor = (list: WordList) => {
  const words = WORDS[list].join('|').replaceAll("'", "'?")
  return new RegExp(`${NOT_BEFORE}(${words})${NOT_AFTER}`, 'iu')
}

export const PATTERNS: Record<WordList, RegExp> = {
  nice: patternFor('nice'),
  swear: patternFor('swear'),
  confused: patternFor('confused'),
}

/** Without code blocks and quoted lines. */
export const ownWords = (text: string) =>
  text
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/^\s*>.*$/gm, ' ')
    .replace(/[‘’]/g, "'")

export const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/**
 * Chinese and Japanese have no spaces between words. Two characters count as one word,
 * which is close to the usual length.
 */
const NO_SPACES = /[\u3005\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]+/g

const withSpaces = (text: string) =>
  text.replace(NO_SPACES, (run) => `${' x'.repeat(Math.ceil(run.length / 2))} `)

/** "don't" is one word. */
export const countWords = (text: string) =>
  withSpaces(text).match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)?.length ?? 0

export type Style = {
  messages: number
  words: Record<WordList, Ref[]>
  repeated: { text: string; count: number }[]
  hours: number[]

  /** Number of words in each message that is not a command or a long paste. */
  lengths: number[]
}

export function measureStyle(sessions: Session[], timeZone?: string): Style {
  const style: Style = {
    messages: 0,
    words: { nice: [], swear: [], confused: [] },
    repeated: [],
    hours: Array(24).fill(0),
    lengths: [],
  }

  const hour = new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone })
  const isNew = firstTime()
  const shortMessages = new Map<string, number>()

  for (const session of sessions.filter(isReadable)) {
    for (const message of humanMessages(session)) {
      if (!isNew(messageKey(session.agent, message))) continue

      style.messages++
      style.hours[Number(hour.format(message.at))]!++

      if (message.text.length <= MAX_WORD_COUNT_LENGTH) addWords(style, message)

      const short = shortText(message.text)
      if (short) increment(shortMessages, short)
    }
  }

  style.repeated = repeatedTexts(shortMessages)

  return style
}

function addWords(style: Style, { text, ref }: HumanEvent) {
  const own = ownWords(text)

  for (const list of WORD_LISTS) {
    if (PATTERNS[list].test(own)) style.words[list].push(ref)
  }

  const words = normalize(withSpaces(own)).split(' ').filter(Boolean).length
  if (words > 0 && !text.startsWith('/')) style.lengths.push(words)
}

/** A short message in its plainest form, so that "Continue!" and "continue" are the same. */
function shortText(text: string): string {
  if (text.length > MAX_REPEATED_LENGTH || text.startsWith('/')) return ''
  return normalize(text.replace(/\[Image #\d+\]/g, ''))
}

export const repeatedTexts = (texts: Map<string, number>) =>
  ranked(texts)
    .filter(({ count }: Count) => count > 1)
    .map(({ name: text, count }) => ({ text, count }))
