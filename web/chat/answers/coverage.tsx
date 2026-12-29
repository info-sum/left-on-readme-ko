import type { Retention } from '../../../src/logs/retention.ts'
import type { Review } from '../../../src/reports/review.ts'
import { AGENTS, type Agent, settingsFile } from '../../../src/shared/agents.ts'
import { dateRange, plural, shortDate } from '../../../src/shared/format.ts'
import { Command } from '../../ui/copy-button.tsx'
import { type Question, say, wide } from '../bubbles.ts'

const A_YEAR = 365

/** The first thing in every chat, so nobody has to guess what the numbers are about. */
export function whatIRead(review: Review, retention: Retention): string {
  const { agent, conversations, style } = review
  const read = `I went through ${plural(conversations, 'conversation')} and ${plural(style.messages, 'message')} of yours, from ${dateRange(review)}.`

  if (!losesChats(agent, retention)) return read

  return `${read} I only keep chats you used in the last ${plural(retention[agent]!, 'day')}.`
}

/** True when the agent deletes chats in less than a year, so the person can change that. */
export const losesChats = (agent: Agent, retention: Retention) => {
  const days = retention[agent]
  return !!AGENTS[agent].cleanup && !!days && days < A_YEAR
}

export function olderQuestion(review: Review, retention: Retention): Question | undefined {
  const { agent, since } = review
  if (!losesChats(agent, retention)) return

  return {
    id: 'older',
    ask: `What about before ${shortDate(since)}?`,
    bubbles: [
      say(
        'If there were older chats, I deleted them. You can make me keep them for a year from now on.',
      ),
      wide(<KeepChats agent={agent} />),
    ],
  }
}

export const KeepChats = ({ agent }: { agent: Agent }) => (
  <>
    <p>Put this in {settingsFile(agent)}:</p>
    <Command text={AGENTS[agent].cleanup!.setting} />
  </>
)
