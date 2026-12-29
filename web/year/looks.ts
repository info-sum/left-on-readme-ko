import type { Type } from '../../src/shared/labels.ts'
import { MOODS } from '../ui/moods.ts'

export type Paint = { ink: string; accent: string; agents: string[] }
export type Look = { ground: string; paint: Paint }

const AGENT_COLORS = ['#ffd84f', '#ff7a4d', '#7cc6c3', '#f9c6d9', '#bfe3a4', '#ffffff']

const look = (ground: string, ink: string, accent: string): Look => ({
  ground,
  paint: { ink, accent, agents: AGENT_COLORS },
})

export const LOOKS = {
  sun: look('#ffd84f', '#2a1238', '#d8315b'),
  sky: look('#a9d6ef', '#0f2d44', '#d8315b'),
  paper: look('#efe4cb', '#33291a', '#c2410c'),
  leaf: look('#bfe3a4', '#1d3a14', '#d8315b'),
  blush: look('#f9c6d9', '#3a0c2c', '#c2185b'),
  coral: look('#f58a5b', '#43120a', '#fff3dc'),
  night: look('#23265c', '#e9e5ff', '#ffd84f'),
  dusk: look('#17193f', '#f3efff', '#ffd84f'),
  sea: look('#7cc6c3', '#0e3136', '#c2185b'),
  rose: look('#f2a9bd', '#46102a', '#ffffff'),
}

const ACCENTS: Partial<Record<Type, string>> = { 'Night owl': '#ffd84f', 'Hot-headed': '#fff3dc' }

export function lookOf(type: Type): Look {
  const { ground, ink } = MOODS[type]
  return look(ground, ink, ACCENTS[type] ?? '#c2185b')
}
