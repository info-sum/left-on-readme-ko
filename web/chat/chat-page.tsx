import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { Report } from '../../src/reports/review.ts'
import { decode } from '../../src/shared/friend-code.ts'
import type { Type } from '../../src/shared/labels.ts'
import { holiday } from '../ui/holiday.ts'
import { isDark, lineColor, MOODS } from '../ui/moods.ts'
import { SPRING } from '../ui/motion.ts'
import { AgentNav } from './agent-nav.tsx'
import { Empty } from './empty.tsx'
import type { View } from './script.tsx'
import { Thread } from './thread.tsx'

type ChatPageProps = {
  report: Report
  start?: string
  onYear?: () => void
  onBill?: () => void
}

export function ChatPage({ report, start, onYear, onBill }: ChatPageProps) {
  const { reviews } = report
  const [first] = useState(() => firstView(report, start))
  const { view, seen, go } = useView(report, first)
  const day = useHoliday()

  useColors(reviews.find(({ agent }) => agent === view)?.status.type ?? 'Low drama')

  /** The keyboard goes to the new chat, because the button that led there is gone. */
  const mustFocusChat = useRef(false)

  useLayoutEffect(() => {
    if (mustFocusChat.current) focusChat()
    mustFocusChat.current = false
  }, [view])

  const goFromChat = (to: View) => {
    mustFocusChat.current = true
    go(to)
  }

  if (!view) return <Empty coverage={report.coverage} />

  const unseen = reviews.find(({ agent }) => !seen.includes(agent))?.agent

  return (
    <div class="app">
      <button class="skip" onClick={focusChat}>
        Skip to the chat
      </button>
      <AgentNav report={report} view={view} onGo={go} onYear={onYear} onBill={onBill} />
      <div class="rooms">
        {seen.map((id) => (
          <Thread
            key={id}
            report={report}
            view={id}
            isActive={id === view}
            day={day}
            next={unseen ?? (reviews.length > 1 ? 'all' : undefined)}
            start={id === first ? start : undefined}
            onGo={goFromChat}
            onYear={onYear}
            onBill={onBill}
          />
        ))}
      </div>
    </div>
  )
}

const focusChat = () =>
  document.querySelector<HTMLElement>('main[data-active=true] .log')?.focus({ preventScroll: true })

const hasView = ({ reviews }: Report, id: string): id is View =>
  id === 'all' ? reviews.length > 1 : reviews.some(({ agent }) => agent === id)

function firstView(report: Report, start?: string): View | undefined {
  const { reviews, rules, friend } = report
  const address = location.hash.slice(1)
  if (hasView(report, address)) return address
  if (rules) return rules.agent

  const rival = friend && decode(friend)?.agent
  if (rival && hasView(report, rival)) return rival
  if (start && hasView(report, 'all')) return 'all'

  const [busiest] = reviews.toSorted((a, b) => b.conversations - a.conversations)

  return busiest?.agent
}

function useView(report: Report, first?: View) {
  const [view, setView] = useState(first)
  const [seen, setSeen] = useState<View[]>(first ? [first] : [])

  const go = (to: View) => {
    skipTransitions()
    setView(to)
    setSeen((all) => (all.includes(to) ? all : [...all, to]))
    history.replaceState(null, '', `#${to}`)
  }

  useEffect(() => {
    const followAddress = () => {
      const id = location.hash.slice(1)
      if (hasView(report, id)) go(id)
    }

    addEventListener('hashchange', followAddress)

    return () => removeEventListener('hashchange', followAddress)
  }, [])

  return { view, seen, go }
}

/** Colours and heights change at once for two frames, because you see this many times. */
function skipTransitions() {
  const root = document.documentElement
  root.dataset.still = ''
  requestAnimationFrame(() => requestAnimationFrame(() => delete root.dataset.still))
}

/** A page can stay open until the next day. */
function useHoliday() {
  const [day, setDay] = useState(holiday)

  useEffect(() => {
    const update = () => setDay(holiday())
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])

  return day
}

function useColors(type: Type) {
  useLayoutEffect(() => {
    const { ground, ink, body } = MOODS[type]

    const colors = {
      '--spring': SPRING,
      '--room': ground,
      '--ink': ink,
      '--deep': lineColor(type),
      '--mine': isDark(type) ? body : ink,
      '--on-mine': isDark(type) ? lineColor(type) : ground,
    }

    for (const [name, value] of Object.entries(colors)) {
      document.documentElement.style.setProperty(name, value)
    }
  }, [type])
}
