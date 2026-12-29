import type { YearFacts } from '../../src/reports/facts.ts'
import { plural } from '../../src/shared/format.ts'
import { labelOf } from '../../src/shared/labels.ts'
import type { Reel } from '../share/reel.ts'
import { COMMAND } from '../ui/project.ts'
import { drawYearCard } from './year-card.ts'
import { agentNames } from './year-shots.ts'
import { YearVideo } from './year-video.ts'

export function yearReel(facts: YearFacts): Reel {
  const { year, type, prompts, active } = facts
  const { shots, draw } = new YearVideo(facts)
  const messages = `${plural(prompts, 'message')} on ${plural(active, 'day')}`
  const label = type === 'Just met' ? 'We just met' : `Left on README says ${labelOf(type, 'me')}`

  return {
    name: String(year),
    title: `Your ${year}`,
    about: 'Only counts and days. It never shows your messages or project names.',
    shots,
    drawShot: draw,
    drawCard: (ctx) => drawYearCard(ctx, facts),
    link: SITE,
    words: `My ${year} with ${agentNames(facts)}: ${messages}. ${label}. How was yours?\n\n${COMMAND}`,
  }
}
