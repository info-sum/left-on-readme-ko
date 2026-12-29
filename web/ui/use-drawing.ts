import { type Inputs, useEffect, useRef } from 'preact/hooks'
import { loadFonts } from '../drawing/canvas.ts'

/**
 * Gives a ref for a canvas. It is drawn when the fonts are ready, and again when an input changes.
 */
export function useDrawing(draw: (canvas: HTMLCanvasElement) => void, inputs: Inputs) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let isCurrent = true

    loadFonts().then(() => {
      if (isCurrent && canvas.current) draw(canvas.current)
    })

    return () => {
      isCurrent = false
    }
  }, inputs)

  return canvas
}
