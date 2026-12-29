import type { Usage } from '../shared/types.ts'

/** The day on which we compared all prices with the pages below. */
export const RATES_FROM = '29 Dec 2026'

type Rate = { models: string[]; input: number; cacheRead: number; output: number }

/**
 * Standard USD per million tokens, from
 * platform.claude.com/docs/en/about-claude/pricing,
 * developers.openai.com/api/docs/pricing, and
 * ai.google.dev/gemini-api/docs/pricing.
 * Do not infer prices from model families.
 */
const RATES: Rate[] = [
  { models: ['claude-opus-5-5', 'claude-opus-5-6'], input: 4, cacheRead: 0.2, output: 20 },
  {
    models: [
      'claude-opus-5',
      'claude-opus-4-8',
      'claude-opus-4-7',
      'claude-opus-4-6',
      'claude-opus-4-5',
    ],
    input: 5,
    cacheRead: 0.5,
    output: 25,
  },
  { models: ['claude-fable-5-2', 'claude-mythos-5-2'], input: 8, cacheRead: 0.2, output: 40 },
  { models: ['claude-fable-5-1', 'claude-mythos-5-1'], input: 10, cacheRead: 0.25, output: 50 },
  { models: ['claude-fable-5', 'claude-mythos-5'], input: 10, cacheRead: 1, output: 50 },
  { models: ['claude-opus-4-1', 'claude-opus-4'], input: 15, cacheRead: 1.5, output: 75 },
  { models: ['claude-sonnet-5-5', 'claude-sonnet-5-6'], input: 2, cacheRead: 0.1, output: 10 },
  { models: ['claude-sonnet-5'], input: 2, cacheRead: 0.2, output: 10 },
  {
    models: ['claude-sonnet-4-6', 'claude-sonnet-4-5', 'claude-sonnet-4'],
    input: 3,
    cacheRead: 0.3,
    output: 15,
  },
  { models: ['claude-haiku-4-5'], input: 1, cacheRead: 0.1, output: 5 },
  { models: ['gpt-6-astra'], input: 10, cacheRead: 1, output: 50 },
  { models: ['gpt-6.3-astra', 'gpt-6.2-astra'], input: 8, cacheRead: 0.4, output: 40 },
  { models: ['gpt-6.2-sol', 'gpt-6.1-sol'], input: 2, cacheRead: 0.1, output: 10 },
  { models: ['gpt-6-sol'], input: 2, cacheRead: 0.2, output: 10 },
  { models: ['gpt-6.1-terra'], input: 1, cacheRead: 0.05, output: 5 },
  { models: ['gpt-6-luna'], input: 0.1, cacheRead: 0.01, output: 0.5 },
  { models: ['gpt-5.5', 'gpt-5.6-sol'], input: 5, cacheRead: 0.5, output: 30 },
  { models: ['gpt-5.6-terra'], input: 2, cacheRead: 0.2, output: 12 },
  { models: ['gpt-5.6-luna'], input: 0.2, cacheRead: 0.02, output: 1.2 },
  { models: ['gpt-5.4'], input: 2.5, cacheRead: 0.25, output: 15 },
  { models: ['gpt-5.4-mini'], input: 0.75, cacheRead: 0.075, output: 4.5 },
  { models: ['gpt-5.4-nano'], input: 0.2, cacheRead: 0.02, output: 1.25 },
  {
    models: ['gpt-5.3-codex', 'gpt-5.2-codex', 'gpt-5.2'],
    input: 1.75,
    cacheRead: 0.175,
    output: 14,
  },
  { models: ['gpt-5.1'], input: 1.25, cacheRead: 0.125, output: 10 },
  { models: ['gemini-4-carbon'], input: 4, cacheRead: 0.2, output: 20 },
  { models: ['gemini-4-neon'], input: 3, cacheRead: 0.15, output: 15 },
  { models: ['gemini-helium', 'gemini-4-hydrogen'], input: 1.5, cacheRead: 0.075, output: 7.5 },
  { models: ['gemini-3.8-flash', 'gemini-3.6-flash'], input: 1.5, cacheRead: 0.15, output: 7.5 },
  {
    models: ['gemini-3.1-pro-preview', 'gemini-3.1-pro-preview-customtools'],
    input: 2,
    cacheRead: 0.2,
    output: 12,
  },
  { models: ['gemini-3-flash-preview'], input: 0.5, cacheRead: 0.05, output: 3 },
  { models: ['gemini-3.5-flash-lite'], input: 0.3, cacheRead: 0.03, output: 2.5 },
  { models: ['gemini-3.1-flash-lite'], input: 0.25, cacheRead: 0.025, output: 1.5 },
  { models: ['gemini-2.5-flash-lite'], input: 0.1, cacheRead: 0.01, output: 0.4 },
]

const rates = new Map(RATES.flatMap((rate) => rate.models.map((model) => [model, rate] as const)))

/** The price of this model depends on the size of the prompt. */
const HAIKU_5_5 = 'claude-haiku-5-5'

const haikuRate = (promptTokens: number): Rate =>
  promptTokens > 100_000
    ? { models: [HAIKU_5_5], input: 0.5, cacheRead: 0.05, output: 2.5 }
    : { models: [HAIKU_5_5], input: 0.1, cacheRead: 0.01, output: 0.5 }

/** Google asks half the price for these two through 31 December 2026. */
const HALF_PRICE = /^gemini-3\.[68]-flash$/
const HALF_PRICE_UNTIL = Date.UTC(2027, 0, 1)

/** Models with a price for fast mode. Most of them cost twice as much. */
const FAST =
  /^(claude-(fable-5-2|mythos-5-2|opus-5|opus-5-5|opus-5-6)|gpt-6.*|gpt-5\.(1|2|4|4-mini|5|6-.*))$/

/**
 * What the speed of an answer does to its price. It is undefined for a
 * speed without a public price.
 */
function speedFactor(model: string, speed: string | undefined, isLong: boolean) {
  if (!speed || speed === 'standard' || speed === 'default') return 1
  if (speed === 'flex') return 0.5

  // Codex writes "priority", the old name of fast mode.
  const isFast = speed === 'fast' || speed === 'priority'
  const hasNoLongPrice = isLong && /^gpt-5\.[45]$/.test(model)
  if (!isFast || !FAST.test(model) || hasNoLongPrice) return

  return model === 'gpt-5.5' ? 2.5 : 2
}

const US_ONLY = 1.1

/**
 * Above this many tokens in a prompt, the prompt costs twice as much
 * and the answer 1.5 times as much.
 */
function longPromptLimit(model: string): number {
  if (/^(gpt-6|gpt-5\.6-|gpt-5\.[45]$)/.test(model)) return 272_000
  return model.startsWith('gemini-3.1-pro') ? 200_000 : Infinity
}

/** `priced` is the number of tokens that have a known price. */
export function estimate(usage: Usage): { total: number; priced: number; usd: number } {
  const { input, output, read, write5 = 0, write60 = 0, unpriced = 0 } = usage
  const total = input + output + read + write5 + write60 + unpriced
  const model = (usage.model ?? '').replace(/-\d{8}$/, '')
  const rate = model === HAIKU_5_5 ? haikuRate(total - output) : rates.get(model)
  const isLong = total - output > longPromptLimit(model)
  const speed = speedFactor(model, usage.speed, isLong)
  if (!rate || !speed) return { total, priced: 0, usd: 0 }

  const isHalfPrice = HALF_PRICE.test(model) && usage.at < HALF_PRICE_UNTIL
  const factor = speed * (isHalfPrice ? 0.5 : 1) * (usage.isUsOnly ? US_ONLY : 1)

  const fresh = (input + 1.25 * write5 + 2 * write60) * rate.input
  const prompt = (fresh + read * rate.cacheRead) * (isLong ? 2 : 1)
  const answer = output * rate.output * (isLong ? 1.5 : 1)

  return { total, priced: total - unpriced, usd: ((prompt + answer) * factor) / 1e6 }
}
