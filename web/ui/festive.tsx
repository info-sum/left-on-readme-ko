import { useLayoutEffect, useRef } from 'preact/hooks'
import { drawHoliday } from '../drawing/holiday-scene.ts'
import type { Holiday } from './holiday.ts'
import { prefersCalm } from './motion.ts'

const UNIT = 2.4
const FRAME_MS = 1000 / 30

/** Seconds until the scene rests. It is hard to read next to a thing that never stops. */
const LENGTH: Record<Holiday, number> = { christmas: 20, 'new-year': 90 }
const STILL_TIME = 3.1

export function Festive({ day, isActive }: { day: Holiday; isActive: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const startedAt = useRef<number>(undefined)

  useLayoutEffect(() => {
    if (!isActive) return

    const element = canvas.current!
    const header = element.previousElementSibling as HTMLElement
    const ctx = element.getContext('2d')!
    const density = Math.min(2, devicePixelRatio)

    startedAt.current ??= performance.now()

    let frame = 0
    let lastPaint = 0
    const age = () => (performance.now() - startedAt.current!) / 1000

    const paint = () => {
      ctx.setTransform(density, 0, 0, density, 0, 0)
      ctx.clearRect(0, 0, element.width, element.height)

      drawHoliday(ctx, {
        day,
        width: element.width / density,
        height: element.height / density,
        top: header.offsetHeight,
        unit: UNIT,
        time: prefersCalm.matches ? STILL_TIME : Math.min(age(), LENGTH[day]),
        isShort: !prefersCalm.matches,
      })
    }

    const animate = (time: number) => {
      if (time - lastPaint >= FRAME_MS - 2) {
        lastPaint = time
        paint()
      }

      if (age() < LENGTH[day]) frame = requestAnimationFrame(animate)
    }

    const resize = new ResizeObserver(() => {
      // The lights need only a strip under the header. Paper falls over the whole chat.
      element.style.height = day === 'christmas' ? `${header.offsetHeight + UNIT * 24}px` : ''
      element.width = element.clientWidth * density
      element.height = element.clientHeight * density
      paint()
    })

    resize.observe(element.parentElement!)

    if (!prefersCalm.matches) frame = requestAnimationFrame(animate)

    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
    }
  }, [day, isActive])

  return <canvas ref={canvas} class="festive" aria-hidden="true" />
}
