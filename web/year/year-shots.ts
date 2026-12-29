import type { YearFacts } from '../../src/reports/facts.ts'
import { AGENTS, list } from '../../src/shared/agents.ts'
import { present } from '../../src/shared/collections.ts'
import { count, hourName, plural } from '../../src/shared/format.ts'
import { labelOf } from '../../src/shared/labels.ts'
import type { Shot } from '../share/reel.ts'
import { commandLines } from '../share/story-scenes.ts'
import { stretchName } from './dates.ts'
import type { Picture } from './draw-scene.ts'
import { LOOKS, lookOf } from './looks.ts'

export type Title = { before?: string; big: string; after?: string }

export const titleText = ({ before, big, after }: Title) => present([before, big, after]).join(' ')

export type YearShot = Shot & Picture & { title: Title; small?: string }

export const agentNames = ({ agents }: YearFacts) =>
  list(agents.map(({ agent }) => AGENTS[agent].name))

export const peakHour = (hours: number[]) => hourName(hours.indexOf(Math.max(...hours)))

export const labelInSentence = (type: YearFacts['type'], who: 'me' | 'you') => {
  const label = labelOf(type, who)
  return /^(We|You)/.test(label) ? label[0]!.toLowerCase() + label.slice(1) : label
}

const timesText = (times: number) => {
  if (times === 1) return 'once'
  return times === 2 ? 'twice' : `${times} times`
}

/** Other people watch this, so it is in the words of the person who shares it. */
export function yearShots(facts: YearFacts): YearShot[] {
  const { year, type, agents, active, prompts, streak, busiest, hours, late, eras } = facts
  const changes = eras.length - 1

  const shots: (Omit<YearShot, 'say'> | false)[] = [
    {
      id: 'cover',
      shape: 'digits',
      look: LOOKS.sun,
      title: {
        before: 'My year with',
        big: agents.length > 1 ? 'coding agents.' : `${agentNames(facts)}.`,
      },
      seconds: 3.4,
    },
    {
      id: 'days',
      shape: 'calendar',
      look: LOOKS.sky,
      title: {
        before: 'I wrote to them on',
        big: count(active),
        after: active === 1 ? 'day' : 'days',
      },
      small: plural(prompts, 'message'),
      seconds: 3.6,
    },
    streak.days > 2 && {
      id: 'streak',
      shape: 'streak',
      look: LOOKS.leaf,
      title: { big: count(streak.days), after: 'days in a row' },
      small: stretchName(year, streak),
      seconds: 3,
    },
    busiest.prompts > 4 && {
      id: 'busiest',
      shape: 'busiest',
      look: LOOKS.coral,
      title: { big: count(busiest.prompts), after: 'messages in one day' },
      seconds: 3,
    },
    {
      id: 'clock',
      shape: 'clock',
      look: LOOKS.night,
      title: { before: 'My hour is', big: peakHour(hours) },
      small: late ? `${plural(late, 'message')} after midnight` : 'And nothing after midnight',
      seconds: 3.4,
    },
    agents.length > 1 &&
      changes > 0 && {
        id: 'agents',
        shape: 'agents',
        look: LOOKS.dusk,
        title: { before: 'I changed my main agent', big: timesText(changes) },
        seconds: 3.6,
      },
    {
      id: 'label',
      shape: 'ring',
      look: lookOf(type),
      title: { before: 'So this year,', big: `${labelInSentence(type, 'me')}.` },
      seconds: 3.8,
    },
    {
      id: 'end',
      shape: 'next',
      look: LOOKS.leaf,
      title: { big: `How was your ${year}?` },
      seconds: 3.8,
    },
  ]

  return present(shots).map((shot) => ({
    ...shot,
    say: present([titleText(shot.title), shot.small, ...(shot.id === 'end' ? commandLines() : [])]),
  }))
}
