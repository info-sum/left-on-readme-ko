import { useLayoutEffect, useRef } from 'react'
import { useCurrentFrame, useVideoConfig } from 'remotion'
import type { Type } from '../../src/shared/labels.ts'
import { drawBuddy } from '../../web/drawing/buddy.ts'
import { lineColor, MOODS } from '../../web/ui/moods.ts'
import { SUN } from './look.ts'
import { pop } from './motion.ts'

/**
 * The first one is also the still picture. The others fit in the square without a heart or an arm.
 */
const FACES: { type: Type; ground: string }[] = [
  { type: 'Ghost', ground: SUN.ground },
  { type: 'Oversharer', ground: MOODS.Oversharer.ground },
  { type: 'Mixed signals', ground: '#ffffff' },
  { type: 'Dry texter', ground: MOODS['Sweet talker'].ground },
]

export const THUMBNAIL_SECONDS = FACES.length * 1.1

/**
 * The character changes its mind about you. The last face leads to the first
 * one, so it can repeat for ever.
 */
export function Thumbnail() {
  const frame = useCurrentFrame()
  const { durationInFrames, width, height, fps } = useVideoConfig()
  const canvas = useRef<HTMLCanvasElement>(null)

  useLayoutEffect(() => {
    const ctx = canvas.current!.getContext('2d')!
    const length = durationInFrames / FACES.length
    const { type, ground } = FACES[Math.floor(frame / length)]!
    const time = (frame % length) / fps

    // The first picture of a face is already large, so a still of it looks right.
    const size = frame === 0 ? 1 : 0.82 + 0.18 * pop(time + 0.04, 0, 0.45)

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = ground
    ctx.fillRect(0, 0, width, height)
    ctx.translate(width / 2 - 4, height / 2 - 6)
    ctx.rotate(Math.sin(time * 5) * 0.04)

    const { body } = MOODS[type]
    drawBuddy(ctx, { type, x: 0, y: 0, scale: 1.3 * size, body, line: lineColor(type) })
  })

  return <canvas ref={canvas} width={width} height={height} />
}
