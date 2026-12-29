import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { Bubble } from './bubbles.ts'

type Reaction = { name: string; emoji: string }

const LOVE: Reaction = { name: 'Love', emoji: '❤️' }

const REACTIONS: Reaction[] = [
  LOVE,
  { name: 'Like', emoji: '👍' },
  { name: 'Dislike', emoji: '👎' },
  { name: 'Funny', emoji: '😂' },
  { name: 'Wow', emoji: '‼️' },
  { name: 'What?', emoji: '❓' },
]

export function Message({ bubble: { kind, body, canReact } }: { bubble: Bubble }) {
  const [reaction, setReaction] = useState<Reaction>()
  const toggle = (next: Reaction) => setReaction(next === reaction ? undefined : next)

  const loveIt = () => {
    getSelection()?.removeAllRanges()
    toggle(LOVE)
  }

  return (
    <div class={`row ${kind}`}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the button next to it does the same for a keyboard */}
      <div class="bubble" onDblClick={canReact ? loveIt : undefined}>
        {body}
        {reaction && (
          <span class="badge" key={reaction.name}>
            <Emoji of={reaction} />
          </span>
        )}
      </div>
      {canReact && <ReactionPicker reaction={reaction} onPick={toggle} />}
    </div>
  )
}

type ReactionPickerProps = { reaction?: Reaction; onPick: (reaction: Reaction) => void }

function ReactionPicker({ reaction, onPick }: ReactionPickerProps) {
  const [isOpen, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  const close = () => {
    // The keyboard goes back to the heart, because the button under it disappears.
    if (box.current!.contains(document.activeElement)) {
      box.current!.querySelector('button')!.focus({ preventScroll: true })
    }

    setOpen(false)
  }

  useLayoutEffect(() => {
    if (!isOpen) return

    const listening = new AbortController()
    const { signal } = listening

    const closeFromOutside = ({ target }: Event) => {
      if (!box.current!.contains(target as Node)) close()
    }

    addEventListener('pointerdown', closeFromOutside, { signal })
    addEventListener('focusin', closeFromOutside, { signal })
    addEventListener('keydown', ({ key }) => key === 'Escape' && close(), { signal })

    return () => listening.abort()
  }, [isOpen])

  return (
    <div class="react" ref={box}>
      <button
        aria-label={reaction ? `Change your reaction. Now: ${reaction.name}` : 'React'}
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
      >
        <Heart />
      </button>
      {isOpen && (
        <div class="tray" role="group" aria-label="Reactions">
          {REACTIONS.map((option) => (
            <button
              key={option.name}
              aria-label={option.name}
              aria-pressed={option === reaction}
              onClick={() => {
                onPick(option)
                close()
              }}
            >
              <Emoji of={option} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const Emoji = ({ of }: { of: Reaction }) => (
  <span class="glyph" aria-hidden="true">
    {of.emoji}
  </span>
)

/** The empty heart next to a message. An emoji that is made grey is too pale on some colours. */
const Heart = () => (
  <svg
    class="heart"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2.2"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M12 20.4C5.6 15.9 3 12.4 3 8.9 3 6.2 5 4.2 7.5 4.2c1.9 0 3.5 1 4.5 2.8 1-1.8 2.6-2.8 4.5-2.8C19 4.2 21 6.2 21 8.9c0 3.5-2.6 7-9 11.5z" />
  </svg>
)
