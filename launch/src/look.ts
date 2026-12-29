import type { Type } from '../../src/shared/labels.ts'
import { MOODS } from '../../web/ui/moods.ts'

const POSTER_FAMILY = '"Readme Squish"'
const MONO_FAMILY = '"SF Mono", ui-monospace, Menlo, monospace'
export const TEXT_FAMILY = '-apple-system, "SF Pro Display", system-ui, sans-serif'

export const poster = (size: number, lineHeight = 1) =>
  `900 ${size}px/${lineHeight} ${POSTER_FAMILY}`

export const text = (size: number, lineHeight: number) =>
  `600 ${size}px/${lineHeight} ${TEXT_FAMILY}`

export const mono = (size: number, lineHeight: number, weight = 600) =>
  `${weight} ${size}px/${lineHeight} ${MONO_FAMILY}`

type Colors = { ground: string; ink: string }

export const PAPER = '#fff'
export const SUN: Colors = { ground: '#ffd84f', ink: '#2a1238' }
const DUSK: Colors = { ground: '#17193f', ink: '#f3efff' }

/** Every scene has the ground of one label, or one of two grounds that no label has. */
export type Mood = Type | 'sun' | 'dusk'

export function colorsOf(mood: Mood): Colors {
  if (mood === 'sun') return SUN
  return mood === 'dusk' ? DUSK : MOODS[mood]
}
