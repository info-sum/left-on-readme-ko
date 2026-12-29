import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion'

const HELD = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const
const OUT = Easing.bezier(0.2, 0.9, 0.25, 1)

type Range = [from: number, to: number]

export const useTime = () => useCurrentFrame() / useVideoConfig().fps

/** Goes from one value to another in a stretch of time, always at the same speed. */
export const move = (time: number, during: Range, values: Range) =>
  interpolate(time, during, values, HELD)

export const glide = (time: number, during: Range, values: Range) =>
  interpolate(time, during, values, { ...HELD, easing: OUT })

/** From 0 to 1. It goes a little too far and comes back. */
export function pop(time: number, from: number, length = 0.5): number {
  const part = (time - from) / length
  if (part <= 0) return 0

  return part >= 1 ? 1 : 1 - Math.exp(-7 * part) * Math.cos(9 * part)
}
