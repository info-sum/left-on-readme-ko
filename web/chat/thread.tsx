import type { RefObject } from 'preact'
import { useMemo, useState } from 'preact/hooks'
import { cardFacts } from '../../src/reports/facts.ts'
import type { Report, Review } from '../../src/reports/review.ts'
import { AGENTS } from '../../src/shared/agents.ts'
import { plural } from '../../src/shared/format.ts'
import { Player } from '../share/player.tsx'
import { recapReel } from '../share/recap-reel.ts'
import { Face } from '../ui/face.tsx'
import { Festive } from '../ui/festive.tsx'
import type { Holiday } from '../ui/holiday.ts'
import { Replies, type Step } from './replies.tsx'
import { HELLO, INBOX, PICK_AGENT, RECAP, scriptFor, type View } from './script.tsx'
import { TurnView } from './turn.tsx'
import { useConversation } from './use-conversation.ts'
import { useThreadMotion } from './use-thread-motion.ts'

const ENOUGH_TURNS = 3

type ThreadProps = {
  report: Report
  view: View
  isActive: boolean
  day?: Holiday
  next?: View
  start?: string
  onGo: (view: View) => void
  onYear?: () => void
  onBill?: () => void
}

export function Thread(props: ThreadProps) {
  const { report, view, isActive, day, next, start, onGo, onYear, onBill } = props
  const review = report.reviews.find(({ agent }) => agent === view)
  const [player, setPlayer] = useState<{ from: Element }>()
  const [isExpanded, setExpanded] = useState(false)
  const recap = useMemo(() => review && recapReel(cardFacts(review)), [review])

  const script = useMemo(() => {
    const onWatch = (from: Element) => setPlayer({ from })
    return scriptFor({ report, view, day, onWatch, onGo, onYear, onBill })
  }, [report, view, day])

  const ending = review ? RECAP : PICK_AGENT
  const canStart = script.some(({ id }) => id === start)

  const { turns, isWaiting, hasAsked, ask } = useConversation({
    view,
    script,
    isActive,
    opening: canStart ? start : openingFor(report, review),
    isFresh: !!start,
    ending,
  })

  const motion = useThreadMotion(isActive, [turns, isExpanded])

  const questionOf = (id: string) => script.find((question) => question.id === id)!
  const last = turns.at(-1)!
  const newest = turns.findLast(({ id }) => id !== HELLO)
  const open = script.filter(({ id }) => id !== HELLO && id !== ending && !hasAsked(id))

  const askWith = (id: string, button: HTMLElement) => {
    motion.choose(button)
    ask(id)
    setExpanded(false)
  }

  const nextStep = (): Step | undefined => {
    if (!hasAsked(ending)) {
      const isEnough = turns.length > ENOUGH_TURNS || !open.length
      if (!isEnough) return

      const { ask: label } = questionOf(ending)

      return { id: ending, label, onPick: (button) => askWith(ending, button) }
    }

    if (!review || !next || isWaiting) return

    const label = next === 'all' ? 'Compare agents' : `Next: ${AGENTS[next].name}`

    return { id: 'go', label, onPick: () => onGo(next) }
  }

  const name = review ? AGENTS[review.agent].name : 'Compare agents'

  const size = review
    ? plural(review.conversations, 'conversation')
    : plural(report.reviews.length, 'agent')

  return (
    <main class="thread" data-active={isActive} data-day={day} inert={!isActive} aria-label={name}>
      <header>
        <Portrait
          review={review}
          reviews={report.reviews}
          onWatch={(from) => setPlayer({ from })}
        />
        <div class="who">
          <h1>{name}</h1>
          <p>
            {isWaiting && last.readAt ? (
              <span key="typing">typing…</span>
            ) : (
              <span key="size">
                {report.demo && 'Demo, '}
                {size}
              </span>
            )}
          </p>
        </div>
        {hasAsked(INBOX) && last.id !== INBOX && <BackToInbox track={motion.track} />}
      </header>
      {day && <Festive day={day} isActive={isActive && !player} />}
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard must be able to scroll the messages */}
      <div class="log" ref={motion.log} role="log" aria-label="Messages" tabIndex={0}>
        <div class="track" ref={motion.track}>
          {turns.map((turn) => (
            <TurnView
              key={turn.id}
              turn={turn}
              question={questionOf(turn.id)}
              report={report}
              review={review}
              isNewest={turn === newest}
              isTyping={turn === last && isWaiting && !!turn.readAt}
            />
          ))}
        </div>
        <span class="end" aria-hidden="true" />
      </div>
      <Replies
        box={motion.replies}
        questions={open}
        step={nextStep()}
        isExpanded={isExpanded}
        onAsk={askWith}
        onExpand={(button, visible) => {
          motion.keepFocus(button, visible)
          setExpanded(true)
        }}
      />
      {player && recap && <Player reel={recap} {...player} onClose={() => setPlayer(undefined)} />}
    </main>
  )
}

function openingFor({ rules, friend }: Report, review?: Review): string | undefined {
  if (!review) return
  if (rules?.agent === review.agent) return 'rules'

  return friend ? 'friend' : undefined
}

type PortraitProps = {
  review?: Review
  reviews: Review[]
  onWatch: (from: Element) => void
}

const Portrait = ({ review, reviews, onWatch }: PortraitProps) =>
  review ? (
    <button
      class="pic ring"
      onClick={(event) => onWatch(event.currentTarget)}
      aria-label="Watch your recap"
      title="Watch your recap"
    >
      <Face type={review.status.type} />
    </button>
  ) : (
    <span class="pic group">
      {reviews.slice(0, 3).map(({ agent, status }) => (
        <Face key={agent} type={status.type} />
      ))}
    </span>
  )

function BackToInbox({ track }: { track: RefObject<HTMLElement | null> }) {
  const goBack = () => {
    const inbox = track.current!.querySelector(`[data-turn="${INBOX}"] .inbox`)!
    inbox.scrollIntoView({ block: 'start' })
    inbox.querySelector<HTMLElement>('input, summary')?.focus({ preventScroll: true })
  }

  return (
    <button class="back-inbox" onClick={goBack}>
      Back to chats
    </button>
  )
}
