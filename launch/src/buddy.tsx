import { type CSSProperties, useLayoutEffect, useRef } from 'react'
import type { Type } from '../../src/shared/labels.ts'
import { drawBuddy } from '../../web/drawing/buddy.ts'
import { lineColor, MOODS } from '../../web/ui/moods.ts'
import { pop, useTime } from './motion.ts'

const WIDTH = 940
const HEIGHT = 860

type BuddyProps = { type: Type; size: number; style?: CSSProperties }

export function Buddy({ type, size, style }: BuddyProps) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useLayoutEffect(() => {
    const ctx = canvas.current!.getContext('2d')!
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, WIDTH, HEIGHT)

    const { body } = MOODS[type]
    drawBuddy(ctx, { type, x: WIDTH / 2, y: HEIGHT / 2, scale: 2, body, line: lineColor(type) })
  }, [type])

  return (
    <canvas
      ref={canvas}
      width={WIDTH}
      height={HEIGHT}
      style={{ width: size, height: (size * HEIGHT) / WIDTH, ...style }}
    />
  )
}

export function CornerBuddy({ from, style, ...buddy }: BuddyProps & { from: number }) {
  const time = useTime()

  return (
    <Buddy
      {...buddy}
      style={{
        position: 'absolute',
        right: 70,
        bottom: 70,
        transformOrigin: '30% 100%',
        scale: String(pop(time, from, 0.6)),
        translate: `0 ${Math.sin(time * 2.6) * 7}px`,
        ...style,
      }}
    />
  )
}
