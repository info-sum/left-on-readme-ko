import type { Ctx } from './canvas.ts'

export const clamp = (value: number) => Math.min(1, Math.max(0, value))

export const ease = (time: number, start = 0, length = 0.6) =>
  1 - (1 - clamp((time - start) / length)) ** 4

export function pop(time: number, start = 0, length = 0.5): number {
  const part = clamp((time - start) / length)
  return part === 1 ? 1 : 1 - Math.exp(-7 * part) * Math.cos(9 * part)
}

export function riseIn(ctx: Ctx, time: number, start: number, distance: number, draw: () => void) {
  const part = ease(time, start)
  if (part === 0) return

  ctx.save()
  ctx.globalAlpha = part
  ctx.translate(0, (1 - part) * distance)
  draw()
  ctx.restore()
}
