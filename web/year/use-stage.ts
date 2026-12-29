import { useLayoutEffect, useRef } from 'preact/hooks'
import type { YearFacts } from '../../src/reports/facts.ts'
import { type Box, loadFonts } from '../drawing/canvas.ts'
import { prefersCalm } from '../ui/motion.ts'
import { above, between, type Dot } from './dots.ts'
import { drawGround, drawPicture, restingDots, SCENE_SECONDS } from './draw-scene.ts'
import type { Point } from './shapes/geometry.ts'
import type { Scene } from './year-scenes.tsx'

/**
 * On a very small phone the text can need all the space. A picture lower than this would be a spot.
 */
const SMALLEST_PICTURE = 44

type Entrance = {
  scene: Scene
  from: Dot[]
  to: Dot[]
  groundBefore: string
  origin: Point
  startedAt: number
}

/** The canvas behind the story. It draws only while something moves. */
export function useStage(facts: YearFacts, scene: Scene) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const box = useRef<Box>({ x: 0, y: 0, w: 1, h: 1 })
  const entrance = useRef<Entrance>(undefined)
  const frame = useRef(0)
  const nextOrigin = useRef<Point>(undefined)

  const drawFrame = (timestamp: number) => {
    const now = entrance.current
    const element = canvas.current
    if (!now || !element) return

    const { clientWidth: width, clientHeight: height } = element
    const ctx = element.getContext('2d')!
    const density = element.width / width

    ctx.setTransform(density, 0, 0, density, 0, 0)

    // The time of a frame can be a little before the click that asked for it.
    const time = Math.max(0, timestamp - now.startedAt) / 1000
    const colors = { before: now.groundBefore, now: now.scene.look.ground }

    drawGround(ctx, { width, height }, colors, now.origin, time)

    if (box.current.h >= SMALLEST_PICTURE) {
      const { from, to } = now
      drawPicture(ctx, { facts, box: box.current, picture: now.scene, from, to, time })
    }

    frame.current = time < SCENE_SECONDS ? requestAnimationFrame(drawFrame) : 0
  }

  const enter = (isStill: boolean) => {
    const screen = canvas.current!.getBoundingClientRect()
    box.current = boxInside(screen, stage.current!.getBoundingClientRect())

    const now = performance.now()
    const old = entrance.current
    const to = restingDots(facts, box.current, scene)
    const start = () =>
      old ? between(old.from, old.to, (now - old.startedAt) / 1000) : above(to, 90, 400)

    entrance.current = {
      scene,
      to,
      from: isStill ? to : start(),
      groundBefore: isStill || !old ? scene.look.ground : old.scene.look.ground,
      origin: nextOrigin.current ?? { x: screen.width / 2, y: screen.height },
      startedAt: isStill ? now - SCENE_SECONDS * 1000 : now,
    }

    nextOrigin.current = undefined
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(drawFrame)
  }

  useLayoutEffect(() => {
    let isCurrent = true

    loadFonts().then(() => {
      if (isCurrent) enter(prefersCalm.matches)
    })

    return () => {
      isCurrent = false
    }
  }, [scene.id])

  // This runs before the screen changes, so a story that closes at once does
  // not leave its observer behind.
  useLayoutEffect(() => {
    const element = canvas.current!
    let size = ''

    const resize = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = element
      if (size === `${width}x${height}`) return

      size = `${width}x${height}`

      const density = Math.min(2, devicePixelRatio)
      element.width = Math.round(width * density)
      element.height = Math.round(height * density)

      if (entrance.current) enter(true)
    })

    resize.observe(element)

    return () => {
      resize.disconnect()
      cancelAnimationFrame(frame.current)
    }
  }, [scene])

  return { canvas, stage, box, nextOrigin }
}

const boxInside = (screen: DOMRect, area: DOMRect): Box => ({
  x: area.left - screen.left,
  y: area.top - screen.top,
  w: Math.max(1, area.width),
  h: Math.max(1, area.height),
})
