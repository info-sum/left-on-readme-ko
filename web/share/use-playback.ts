import type { RefObject } from 'preact'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { fitToScreen, loadFonts } from '../drawing/canvas.ts'
import { prefersCalm } from '../ui/motion.ts'
import { STORY } from './poster.ts'
import { type Reel, STILL_TIME } from './reel.ts'

const LONGEST_STEP = 0.1

/** What the drawing loop reads. It changes on every frame, so it is not state. */
type Clock = {
  index: number
  time: number
  isHeld: boolean
  isPaused: boolean
  hasEnded: boolean
}

const isMoving = ({ isHeld, isPaused, hasEnded }: Clock) => !isHeld && !isPaused && !hasEnded

type PlaybackProps = {
  reel: Reel
  canvas: RefObject<HTMLCanvasElement | null>
  bars: RefObject<HTMLElement | null>
}

export function usePlayback({ reel, canvas, bars }: PlaybackProps) {
  const { shots } = reel
  const [index, setIndex] = useState(0)
  const [isPlaying, setPlaying] = useState(!prefersCalm.matches)

  const clock = useRef<Clock>({
    index: 0,
    time: prefersCalm.matches ? STILL_TIME : 0,
    isHeld: false,
    isPaused: prefersCalm.matches,
    hasEnded: false,
  })

  const wake = useRef(() => {})

  useLayoutEffect(() => {
    let frame = 0
    let lastFrameAt = 0
    let isReady = false
    let isClosed = false
    let ctx = fitToScreen(canvas.current!, STORY)

    const goOn = () => {
      const now = clock.current
      if (now.time <= shots[now.index]!.seconds) return

      if (now.index < shots.length - 1) {
        now.index++
        now.time = 0
        setIndex(now.index)
      } else {
        now.hasEnded = true
        setPlaying(false)
      }
    }

    const drawFrame = (timestamp: number) => {
      const now = clock.current
      const wasMoving = isMoving(now)

      if (wasMoving) {
        if (lastFrameAt) now.time += Math.min(LONGEST_STEP, (timestamp - lastFrameAt) / 1000)
        goOn()
      }

      lastFrameAt = wasMoving ? timestamp : 0
      reel.drawShot(ctx, now.index, now.time)
      fillBars(bars.current!, now, shots[now.index]!.seconds)

      // A picture that does not move needs no new drawing.
      frame = wasMoving ? requestAnimationFrame(drawFrame) : 0
    }

    wake.current = () => {
      if (isReady && !frame) frame = requestAnimationFrame(drawFrame)
    }

    const resize = new ResizeObserver(() => {
      ctx = fitToScreen(canvas.current!, STORY)
      wake.current()
    })

    loadFonts().then(() => {
      if (isClosed || !canvas.current) return

      isReady = true
      resize.observe(canvas.current)
      wake.current()
    })

    return () => {
      isClosed = true
      isReady = false
      resize.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [reel])

  const goTo = (next: number) => {
    if (next < 0 || next >= shots.length) return

    const { isPaused } = clock.current

    Object.assign(clock.current, {
      index: next,
      time: isPaused ? STILL_TIME : 0,
      hasEnded: false,
    })

    setIndex(next)
    setPlaying(!isPaused)
    wake.current()
  }

  const togglePlay = () => {
    const now = clock.current
    now.isPaused = !now.hasEnded && !now.isPaused

    if (now.hasEnded) return goTo(0)

    setPlaying(!now.isPaused)
    wake.current()
  }

  const hold = () => {
    clock.current.isHeld = true
  }

  const release = () => {
    clock.current.isHeld = false
    wake.current()
  }

  return { index, isPlaying, goTo, togglePlay, hold, release }
}

function fillBars(bars: HTMLElement, { index, time }: Clock, seconds: number) {
  for (const [i, bar] of bars.querySelectorAll('i').entries()) {
    const partOfCurrent = i === index ? Math.min(1, time / seconds) : 0
    bar.style.transform = `scaleX(${i < index ? 1 : partOfCurrent})`
  }
}
