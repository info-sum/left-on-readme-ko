import { useCallback, useEffect, useLayoutEffect, useState } from 'preact/hooks'
import { prefersCalm } from '../ui/motion.ts'
import type { Question } from './bubbles.ts'
import { HELLO, type View } from './script.tsx'

export type Turn = { id: string; sentAt: number; readAt?: number; shown: number }

/**
 * In milliseconds: before "Read", before the first bubble, between the
 * others, and before the goodbye.
 */
const PAUSE = { read: 420, first: 720, next: 560, end: 1400 }
const ALL = Infinity

type ConversationProps = {
  view: View
  script: Question[]
  isActive: boolean
  opening?: string

  /** A new opening wins over the questions that you asked before a reload. */
  isFresh: boolean
  ending: string
}

export function useConversation(props: ConversationProps) {
  const { view, script, isActive, opening, isFresh, ending } = props

  const [turns, setTurns] = useState<Turn[]>(
    () => (isFresh ? undefined : recall(view, script)) ?? firstTurns(opening),
  )

  const last = turns.at(-1)!
  const hasAsked = (id: string) => turns.some((turn) => turn.id === id)
  const answer = script.find(({ id }) => id === last.id)!
  const isWaiting = last.shown < answer.bubbles.length

  const ask = useCallback((id: string) => {
    const now = Date.now()

    setTurns((all) => {
      if (all.some((turn) => turn.id === id)) return all

      const next = prefersCalm.matches
        ? { id, sentAt: now, readAt: now, shown: ALL }
        : { id, sentAt: now, shown: 0 }

      return [...all.map((turn) => complete(turn, now)), next]
    })
  }, [])

  useEffect(() => {
    if (!isActive) return

    const changeLast = (patch: Partial<Turn>) =>
      setTurns((all) => all.map((turn) => (turn.id === last.id ? { ...turn, ...patch } : turn)))

    const after = (ms: number, action: () => void) => {
      const timer = setTimeout(action, ms)
      return () => clearTimeout(timer)
    }

    if (!last.readAt) return after(PAUSE.read, () => changeLast({ readAt: Date.now() }))

    if (isWaiting) {
      const pause = last.shown ? PAUSE.next : PAUSE.first
      return after(pause, () => changeLast({ shown: last.shown + 1 }))
    }

    const isDone = script.every(({ id, isTopic }) => !isTopic || hasAsked(id))
    if (isDone && !hasAsked(ending)) return after(PAUSE.end, () => ask(ending))
  }, [turns, isActive])

  useLayoutEffect(() => {
    if (!isActive) setTurns((all) => all.map((turn) => complete(turn, Date.now())))
  }, [isActive])

  useEffect(() => remember(view, turns), [turns])

  return { turns, isWaiting, hasAsked, ask }
}

const complete = (turn: Turn, now: number): Turn => ({
  ...turn,
  readAt: turn.readAt ?? now,
  shown: ALL,
})

function firstTurns(opening?: string): Turn[] {
  const now = Date.now()
  const shown = prefersCalm.matches || opening ? ALL : 0
  const ids = opening ? [HELLO, opening] : [HELLO]

  return ids.map((id) => ({ id, sentAt: now, readAt: now, shown }))
}

const storageKey = (view: View) =>
  `left-on-readme-seen:${location.pathname}${location.search}:${view}`

/**
 * Keeps only which questions you asked, and when. The browser can
 * forbid it, and then nothing is kept.
 */
function remember(view: View, turns: Turn[]) {
  const kept = turns.map(({ id, sentAt, readAt }) => ({ id, sentAt, readAt }))
  try {
    sessionStorage.setItem(storageKey(view), JSON.stringify(kept))
  } catch {}
}

function recall(view: View, script: Question[]): Turn[] | undefined {
  try {
    const turns: Turn[] = JSON.parse(sessionStorage.getItem(storageKey(view))!)
    if (turns[0]?.id !== HELLO) return

    return turns
      .filter((turn) => script.some(({ id }) => id === turn.id))
      .map((turn) => complete(turn, turn.sentAt))
  } catch {}
}
