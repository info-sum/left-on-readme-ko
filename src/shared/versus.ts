import type { CardFacts } from '../reports/facts.ts'
import { AGENTS } from './agents.ts'
import { duration } from './format.ts'

type Side = 'you' | 'friend' | 'tie'
export type Round = { title: string; you: string; friend: string; worse: Side }

/** Compares only what both people have. */
export function versus(you: CardFacts, friend: CardFacts): Round[] {
  const compareTimes = (title: string, fact: 'yourReply' | 'silence') => {
    const [yours, theirs] = [you[fact], friend[fact]]
    if (yours === undefined || theirs === undefined) return []

    return [roundOf(title, yours, theirs, duration)]
  }

  const compareRates = (title: string, fact: 'fights' | 'leftOnRead') =>
    roundOf(title, inTenChats(you, fact), inTenChats(friend, fact), String)

  // Some agents do not log refused actions. Their fights are not comparable with the others.
  const haveSameFights = AGENTS[you.agent].logsRefusals === AGENTS[friend.agent].logsRefusals

  return [
    ...compareTimes('Typical reply', 'yourReply'),
    ...compareTimes('Longest silence', 'silence'),
    ...(haveSameFights ? [compareRates('Fights in 10 conversations', 'fights')] : []),
    compareRates('Unanswered questions in 10 conversations', 'leftOnRead'),
  ]
}

const inTenChats = (facts: CardFacts, fact: 'fights' | 'leftOnRead') =>
  Math.round((facts[fact] / Math.max(1, facts.conversations)) * 100) / 10

/**
 * The higher number is worse. Equal text is a tie, so a hidden difference never decides a round.
 */
function roundOf(
  title: string,
  yours: number,
  theirs: number,
  format: (value: number) => string,
): Round {
  const you = format(yours)
  const friend = format(theirs)
  if (you === friend) return { title, you, friend, worse: 'tie' }

  return { title, you, friend, worse: yours > theirs ? 'you' : 'friend' }
}

export function verdict(rounds: Round[]): string {
  if (!rounds.length) return 'Not enough to compare yet'

  const lostBy = (side: Side) => rounds.filter((round) => round.worse === side).length
  const you = lostBy('you')
  const friend = lostBy('friend')
  if (you === friend) return "It's a tie. You're both the problem"

  return you > friend ? "You're the worse partner" : 'Your friend is the worse partner'
}
