import type { Type } from '../../src/shared/labels.ts'

export type Mood = { ground: string; ink: string; body: string }

export const MOODS: Record<Type, Mood> = {
  'Sweet talker': { ground: '#bfe3a4', ink: '#1d3a14', body: '#fff6d6' },
  'Hot-headed': { ground: '#f58a5b', ink: '#43120a', body: '#ffe9c9' },
  'Mixed signals': { ground: '#f3cf4e', ink: '#3d2a06', body: '#7fc4c9' },
  'Night owl': { ground: '#3b3f8f', ink: '#f3efff', body: '#b8b2f2' },
  'Broken record': { ground: '#7cc6c3', ink: '#0e3136', body: '#f7a64a' },
  Ghost: { ground: '#c9cfe6', ink: '#1f2547', body: '#ffffff' },
  'Control freak': { ground: '#f2a9bd', ink: '#46102a', body: '#ffd84f' },
  'Dry texter': { ground: '#dccfb4', ink: '#33291a', body: '#c08f5a' },
  Oversharer: { ground: '#f9c6d9', ink: '#3a0c2c', body: '#ff7a4d' },
  'Low drama': { ground: '#a9d6ef', ink: '#0f2d44', body: '#ffffff' },
  'Just met': { ground: '#f9c6d9', ink: '#3a0c2c', body: '#ffffff' },
}

/** The only label with a dark ground and light text. */
export const isDark = (type: Type) => type === 'Night owl'

export const lineColor = (type: Type) => (isDark(type) ? '#17193f' : MOODS[type].ink)

/** The body of the character, or white where it would disappear on a ground of the same colour. */
export const bodyOn = (ground: string, type: Type) =>
  MOODS[type].body === ground ? '#ffffff' : MOODS[type].body
