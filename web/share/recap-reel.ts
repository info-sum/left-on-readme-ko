import type { CardFacts } from '../../src/reports/facts.ts'
import { AGENTS } from '../../src/shared/agents.ts'
import { encode } from '../../src/shared/friend-code.ts'
import { labelOf } from '../../src/shared/labels.ts'
import { COMMAND } from '../ui/project.ts'
import { drawCard } from './card.ts'
import type { Reel } from './reel.ts'
import { drawStory } from './story.ts'
import { scenesOf } from './story-scenes.ts'

export const friendLink = (facts: CardFacts) => (SITE ? `${SITE}/#${encode(facts)}` : '')

export function labelSentence({ type, agent }: CardFacts): string {
  const { name } = AGENTS[agent]
  if (type === 'Just met') return `I just met ${name}`

  return `Left on README says ${labelOf(type, 'me')} with ${name}`
}

export const recapReel = (facts: CardFacts): Reel => ({
  name: facts.agent,
  title: 'Your recap',
  about: 'A short video of your numbers. It never shows your messages or project names.',
  shots: scenesOf(facts),
  drawShot: (ctx, index, time) => drawStory(ctx, facts, index, time),
  drawCard: (ctx) => drawCard(ctx, facts),
  words: `${labelSentence(facts)}. How do you treat your coding agent?\n\n${COMMAND}`,
  link: friendLink(facts),
})
