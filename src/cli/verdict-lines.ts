import type { CardFacts } from '../reports/facts.ts'
import { duration, plural } from '../shared/format.ts'
import { labelOf } from '../shared/labels.ts'

export function verdictLines({ type, yourReply, agentReply, fights, leftOnRead }: CardFacts) {
  const lines = [`${labelOf(type, 'you')}.`]

  if (yourReply !== undefined && agentReply !== undefined) {
    lines.push(`I start to answer in ${duration(agentReply)}. You take ${duration(yourReply)}.`)
  }

  if (fights) lines.push(`We had ${plural(fights, 'fight')}.`)
  if (leftOnRead) lines.push(`You left ${plural(leftOnRead, 'question')} on read.`)

  return lines
}
