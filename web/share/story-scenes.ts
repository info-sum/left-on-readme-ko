import type { CardFacts } from '../../src/reports/facts.ts'
import { AGENTS } from '../../src/shared/agents.ts'
import { duration, plural } from '../../src/shared/format.ts'
import { labelOf } from '../../src/shared/labels.ts'
import { COMMAND, HOST } from '../ui/project.ts'
import type { Shot } from './reel.ts'

export type NumberScene = Shot & {
  id: 'silence' | 'fights' | 'read'
  before: string
  big: string
  after?: string
}

type ReplyScene = Shot & { id: 'reply'; times: { label: string; ms: number }[] }
type TitleScene = Shot & { id: 'verdict' | 'end' }
export type Scene = NumberScene | ReplyScene | TitleScene

/**
 * Other people watch this, so it is in the words of the person who shares it. A
 * missing or zero fact has no scene.
 */
export function scenesOf(facts: CardFacts): Scene[] {
  const { type, silence, fights, leftOnRead } = facts

  const scenes: (Scene | undefined)[] = [
    { id: 'verdict', say: [labelOf(type, 'me')], seconds: 3.4 },
    replyScene(facts),
    silence === undefined
      ? undefined
      : numberScene('silence', 3.2, 'Once, I said nothing for', duration(silence)),
    fights ? numberScene('fights', 3, 'We had', plural(fights, 'fight')) : undefined,
    leftOnRead
      ? numberScene('read', 3.2, 'I left', plural(leftOnRead, 'question'), 'on read')
      : undefined,
    { id: 'end', say: ['How do you treat your agent?', ...commandLines()], seconds: 3.6 },
  ]

  return scenes.filter((scene) => scene !== undefined)
}

/** What a screen reader says at the end of a video. */
export const commandLines = () => (HOST ? [COMMAND, HOST] : [COMMAND])

function replyScene({ agent, agentReply, yourReply }: CardFacts): ReplyScene | undefined {
  if (agentReply === undefined || yourReply === undefined) return

  const times = [
    { label: `${AGENTS[agent].name} starts to answer in`, ms: agentReply },
    { label: 'I take', ms: yourReply },
  ]

  const say = times.map(({ label, ms }) => `${label} ${duration(ms)}.`)

  return { id: 'reply', say, times, seconds: 3.6 }
}

function numberScene(
  id: NumberScene['id'],
  seconds: number,
  before: string,
  big: string,
  after?: string,
): NumberScene {
  const say = [`${[before, big, after].filter(Boolean).join(' ')}.`]
  return { id, say, before, big, after, seconds }
}
