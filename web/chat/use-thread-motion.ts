import { type Inputs, useLayoutEffect, useRef } from 'preact/hooks'
import { prefersCalm, SPRING } from '../ui/motion.ts'

const SPRING_MS = 620

/** The end of the chat counts as visible when it is this close. In pixels. */
const NEAR_END = 160

function slideFrom(element: Element, x: number, y: number, scale = 1) {
  if (prefersCalm.matches || (Math.abs(x) < 1 && Math.abs(y) < 1)) return

  return element.animate(
    [
      { transform: `translate(${x}px, ${y}px) scale(${scale})` },
      { transform: 'translate(0, 0) scale(1)' },
    ],
    { duration: SPRING_MS, easing: SPRING, composite: scale === 1 ? 'add' : 'replace' },
  )
}

const fontSizeOf = (element: Element) => Number.parseFloat(getComputedStyle(element).fontSize)

export function useThreadMotion(isActive: boolean, inputs: Inputs) {
  const log = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const replies = useRef<HTMLDivElement>(null)
  const isNearEnd = useRef(true)
  const chosen = useRef<{ box: DOMRect; fontSize: number }>(undefined)
  const replyBoxes = useRef(new Map<string, DOMRect>())
  const nextFocus = useRef<number>(undefined)

  const scrollToNewest = () => {
    const box = log.current!
    const newest = track.current!.lastElementChild as HTMLElement
    const isFirst = track.current!.childElementCount === 1
    const before = box.scrollTop
    const end = box.scrollHeight - box.clientHeight
    const goal = isFirst ? 0 : Math.max(0, Math.min(end, newest.offsetTop - 12))

    if (isNearEnd.current && goal > before) box.scrollTop = goal
    if (isActive) slideFrom(track.current!, 0, box.scrollTop - before)
  }

  const flyChosenReply = () => {
    const from = chosen.current

    chosen.current = undefined

    const turn = track.current!.lastElementChild!
    const question = turn.querySelector('.me')
    if (!from || !question || prefersCalm.matches) return

    const to = question.getBoundingClientRect()
    const x = from.box.left + from.box.width / 2 - to.left - to.width / 2
    const y = from.box.bottom - to.bottom
    const flight = slideFrom(question, x, y, from.fontSize / fontSizeOf(question))

    turn
      .querySelector('.receipt')!
      .animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], { duration: 560 })

    log.current!.classList.add('flying')
    flight?.finished.finally(() => log.current?.classList.remove('flying'))
  }

  const moveReplies = () => {
    const before = replyBoxes.current

    replyBoxes.current = new Map()

    for (const reply of replies.current!.querySelectorAll<HTMLElement>('[data-id]')) {
      const box = reply.getBoundingClientRect()
      const old = before.get(reply.dataset.id!)

      replyBoxes.current.set(reply.dataset.id!, box)

      if (!old || !isActive || prefersCalm.matches) continue

      // A reply that changes rows would cross the others, so it fades in at its new place.
      if (Math.abs(old.top - box.top) < 1) slideFrom(reply, old.right - box.right, 0)
      else reply.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' })
    }
  }

  const restoreFocus = () => {
    if (nextFocus.current === undefined) return

    const buttons = replies.current!.querySelectorAll('button')
    const target = buttons[nextFocus.current] ?? log.current!

    nextFocus.current = undefined
    target.focus({ preventScroll: true })
  }

  const makeRoomForReplies = () =>
    log.current!.style.setProperty('--foot', `${replies.current!.offsetHeight}px`)

  useLayoutEffect(() => {
    makeRoomForReplies()
    scrollToNewest()
    flyChosenReply()
    moveReplies()
    restoreFocus()
  }, inputs)

  useLayoutEffect(() => {
    const resize = new ResizeObserver(() => {
      makeRoomForReplies()
      replyBoxes.current.clear()
    })

    resize.observe(replies.current!)

    const end = new IntersectionObserver(
      ([entry]) => {
        isNearEnd.current = entry!.isIntersecting
      },
      { root: log.current!, rootMargin: `0px 0px ${NEAR_END}px 0px` },
    )

    end.observe(log.current!.querySelector('.end')!)

    return () => {
      resize.disconnect()
      end.disconnect()
    }
  }, [])

  useLayoutEffect(() => {
    if (isActive) return

    for (const animation of log.current!.getAnimations({ subtree: true })) {
      if (!(animation instanceof CSSAnimation)) animation.finish()
    }
  }, [isActive])

  const choose = (reply: HTMLElement) => {
    chosen.current = { box: reply.getBoundingClientRect(), fontSize: fontSizeOf(reply) }
    isNearEnd.current = true
    keepFocus(reply, 0)
  }

  /** Moves the keyboard to another reply, but only when a keyboard is in use. */
  const keepFocus = (reply: HTMLElement, index: number) => {
    if (reply.matches(':focus-visible')) nextFocus.current = index
  }

  return { log, track, replies, choose, keepFocus }
}
