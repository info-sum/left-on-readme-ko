import { useEffect, useRef } from 'preact/hooks'
import type { Type } from '../../src/shared/labels.ts'
import { drawBuddy } from '../drawing/buddy.ts'
import { fitToScreen } from '../drawing/canvas.ts'
import { holiday } from './holiday.ts'
import { lineColor, MOODS } from './moods.ts'

const FACE = { width: 350, height: 290 }

export function Face({ type }: { type: Type }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => drawFace(canvas.current!, type), [type])
  return <canvas ref={canvas} class="face" {...FACE} aria-hidden="true" />
}

function drawFace(canvas: HTMLCanvasElement, type: Type) {
  const ctx = fitToScreen(canvas, FACE)
  const buddy = { type, x: 175, body: MOODS[type].body, line: lineColor(type) }

  if (holiday()) {
    drawBuddy(ctx, { ...buddy, y: 172, scale: 0.8 })
    return
  }

  drawBuddy(ctx, { ...buddy, y: 138, scale: 1 })
  ctx.clearRect(340, 0, 10, 290)
  ctx.clearRect(303, 0, 47, 32)
  ctx.clearRect(0, 0, 10, 290)
}
