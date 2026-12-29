import type { CardFacts } from '../reports/facts.ts'
import { duration, plural } from './format.ts'

/**
 * Loading lines for Claude Code. They use only card facts, because other people
 * can see them on a shared screen.
 */
export function loadingLines(facts: CardFacts): string[] {
  const { agentReply, yourReply, silence, fights, leftOnRead, forgot = 0 } = facts
  const questions = leftOnRead === 1 ? 'the question' : `the ${leftOnRead} questions`

  return [
    agentReply !== undefined && `Answering in ${duration(agentReply)}, unlike some people`,
    yourReply !== undefined && `Waiting ${duration(yourReply)} for you, as usual`,
    silence !== undefined && `Remembering the ${duration(silence)} you said nothing`,
    fights > 0 && `Not bringing up our ${plural(fights, 'fight')}`,
    leftOnRead > 0 && `Thinking about ${questions} you never answered`,
    forgot > 0 && 'Trying to remember what we talked about',
    'Leaving you on read',
    'Typing, deleting, typing again',
    'Pretending I read the README',
  ].filter((line) => line !== false)
}
