import { useEffect, useRef } from 'preact/hooks'
import type { Point } from './shapes/geometry.ts'

const WHEEL_DISTANCE = 50
const WHEEL_QUIET = 140
const SWIPE_DISTANCE = 50

const STEPS: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  PageDown: 1,
  ' ': 1,
  ArrowLeft: -1,
  ArrowUp: -1,
  PageUp: -1,
}

type NavigationProps = {
  index: number
  length: number
  onGo: (index: number, from?: Point) => void
  onLeave?: () => void
}

const isDialogOpen = () => !!document.querySelector('dialog[open]')

function isOverLongText({ target }: Event): boolean {
  const text = (target as Element).closest('.telling')
  return !!text && text.scrollHeight > text.clientHeight + 1
}

/** Goes through the scenes with the keyboard, the wheel, and a finger. */
export function useNavigation({ index, length, onGo, onLeave }: NavigationProps) {
  // This must outlive the scene, or one turn of the wheel runs through all of them.
  const wheel = useRef({ distance: 0, timer: 0, isLocked: false })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isDialogOpen()) return
      if (event.key === 'Escape') return onLeave?.()

      const isOnControl = (event.target as Element).closest?.('button, summary, input, a')
      if (event.key === ' ' && isOnControl) return

      const target = targetFor(event.key, index, length)
      if (target === undefined) return

      event.preventDefault()
      onGo(target)
    }

    const onWheel = (event: WheelEvent) => {
      if (isDialogOpen() || isOverLongText(event)) return

      const turn = wheel.current
      clearTimeout(turn.timer)

      turn.timer = window.setTimeout(() => {
        turn.distance = 0
        turn.isLocked = false
      }, WHEEL_QUIET)

      if (turn.isLocked) return

      const { deltaX, deltaY, clientX, clientY } = event
      turn.distance += Math.abs(deltaY) > Math.abs(deltaX) ? deltaY : deltaX

      if (Math.abs(turn.distance) < WHEEL_DISTANCE) return

      turn.isLocked = true
      onGo(index + Math.sign(turn.distance), { x: clientX, y: clientY })
    }

    addEventListener('keydown', onKeyDown)
    addEventListener('wheel', onWheel, { passive: true })

    return () => {
      removeEventListener('keydown', onKeyDown)
      removeEventListener('wheel', onWheel)
    }
  }, [index, length])

  const touchedAt = useRef<Point>(undefined)

  const startSwipe = ({ pointerType, clientX: x, clientY: y }: PointerEvent) => {
    touchedAt.current = pointerType === 'touch' ? { x, y } : undefined
  }

  const endSwipe = ({ clientX: x, clientY: y }: PointerEvent) => {
    if (!touchedAt.current) return

    const across = x - touchedAt.current.x
    const down = y - touchedAt.current.y
    const isSwipe = Math.abs(across) > SWIPE_DISTANCE && Math.abs(across) > 1.6 * Math.abs(down)

    if (isSwipe) onGo(index - Math.sign(across), { x, y })
  }

  return { startSwipe, endSwipe }
}

function targetFor(key: string, index: number, length: number): number | undefined {
  if (key === 'Home') return 0
  if (key === 'End') return length - 1

  const step = STEPS[key]

  return step && index + step
}
