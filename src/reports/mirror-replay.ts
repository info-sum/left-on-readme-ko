import { ruleFor } from '../metrics/requests.ts'
import { increment } from '../shared/collections.ts'

/** What you typed after an answer, and the sign in the answer that the guess uses. */
export type Pair = { at: number; agent: string; said: string; reply: string; cue: string }
export type Chat = { start: number; end: number; pairs: Pair[] }

type Round = Pair & { guess: string; correct: boolean; support: number }
type Guess = { type: string; support: number }

const MAX_EXCERPT = 260
const SHOWN = 24

export const excerpt = (text: string) =>
  text.length > MAX_EXCERPT ? `${text.slice(0, MAX_EXCERPT - 1)}…` : text

export const newestFirst = (a: { at: number }, b: { at: number }) => b.at - a.at

export function cueOf(answer: string): string {
  if (answer.endsWith('?')) return 'a question mark'
  if (/\b(?:tests?|passed|passing|specs?)\b/i.test(answer)) return 'a mention of tests or passing'

  return 'a response without either signal'
}

function replyType(text: string): string | undefined {
  const rule = ruleFor(text)
  if (rule) return rule

  if (/^(?:yes|ok|okay|sure|go ahead|do it|yep|continue|proceed)[.! ,]*$/i.test(text)) {
    return 'A short go-ahead'
  }

  if (/^(?:please )?(?:commit|push|open a pr|create a pr)\b/i.test(text)) {
    return 'A request to commit, push or open a PR'
  }

  if (/^(?:no\b|actually\b|instead\b|that['’]s wrong|that is wrong)/i.test(text)) {
    return 'A reply starting with “no”, “actually”, “instead” or “that’s wrong”'
  }

  if (text.endsWith('?')) return 'A question'
}

/**
 * Goes through your chats again, and guesses each reply from the chats that had ended before it.
 */
export function replay(chats: Chat[]) {
  const memory = new Memory()
  const byStart = chats.toSorted((a, b) => a.start - b.start)
  const byEnd = chats.toSorted((a, b) => a.end - b.end)
  const rounds: Round[] = []
  const memories: (Pair & { alternative: string })[] = []
  let learned = 0
  let eligible = 0

  for (const chat of byStart) {
    // A chat that overlaps the current one cannot teach the predictor anything yet.
    while (learned < byEnd.length && byEnd[learned]!.end < chat.start) {
      memory.learn(byEnd[learned]!)
      learned++
    }

    eligible += chat.pairs.length

    for (const pair of chat.pairs) {
      const reply = excerpt(pair.reply)
      const alternative = memory.otherReply(reply)

      if (alternative) memories.push({ ...pair, reply, alternative })

      const guess = memory.guess(pair.cue)
      if (!guess) continue

      const correct = guess.type === replyType(pair.reply)
      rounds.push({ ...pair, reply, guess: guess.type, correct, support: guess.support })
    }
  }

  return {
    total: rounds.length,
    hits: rounds.filter((round) => round.correct).length,
    eligible,
    rounds: rounds.sort(newestFirst).slice(0, SHOWN),
    memories: memories.sort(newestFirst).slice(0, SHOWN),
  }
}

class Memory {
  /** For each cue, the number of answers that had it. */
  private readonly answers = new Map<string, number>()

  /** For each cue, the number of chats with each type of reply. */
  private readonly replyTypes = new Map<string, Map<string, number>>()

  /** The two newest replies that differ, for the wrong choice in the game. */
  private newestReplies: string[] = []

  learn({ pairs }: Chat) {
    const inThisChat = new Set<string>()

    for (const { cue, reply } of pairs) {
      this.remember(excerpt(reply))
      increment(this.answers, cue)

      const type = replyType(reply)
      if (!type || inThisChat.has(cue + type)) continue

      inThisChat.add(cue + type)

      const types = this.replyTypes.get(cue) ?? new Map<string, number>()
      this.replyTypes.set(cue, types)
      increment(types, type)
    }
  }

  /**
   * The most frequent reply after this cue, when it came at least twice and
   * after a third of the answers.
   */
  guess(cue: string): Guess | undefined {
    const [best] = [...(this.replyTypes.get(cue) ?? [])].sort((a, b) => b[1] - a[1])
    if (!best) return

    const [type, support] = best
    const isHabit = support >= 2 && support * 3 >= (this.answers.get(cue) ?? 0)

    return isHabit ? { type, support } : undefined
  }

  otherReply(reply: string): string | undefined {
    return this.newestReplies.find((earlier) => earlier !== reply)
  }

  private remember(reply: string) {
    if (reply === this.newestReplies[0]) return
    this.newestReplies = [reply, ...this.newestReplies].slice(0, 2)
  }
}
