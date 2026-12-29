import { useLayoutEffect, useRef } from 'preact/hooks'
import { prefersCalm } from '../ui/motion.ts'
import { STORY } from './poster.ts'
import { type Reel, spoken } from './reel.ts'
import { SharePanel } from './share-panel.tsx'
import { usePlayback } from './use-playback.ts'

/** A longer press only stops the picture for a moment. In milliseconds. */
const LONGEST_TAP = 250
const PAUSE_ICON = 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z'
const PLAY_ICON = 'M8 5l11 7-11 7z'

type PlayerProps = {
  reel: Reel
  from: Element
  onClose: () => void
}

export function Player({ reel, from, onClose }: PlayerProps) {
  const { dialog, close } = useGrowingDialog(from, onClose)
  const canvas = useRef<HTMLCanvasElement>(null)
  const bars = useRef<HTMLDivElement>(null)
  const { index, isPlaying, goTo, togglePlay, hold, release } = usePlayback({ reel, canvas, bars })
  const words = spoken(reel.shots[index]!)

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowRight') goTo(index + 1)
    if (event.key === 'ArrowLeft') goTo(index - 1)

    if (event.key === ' ' && !(event.target as Element).closest('button, a')) {
      event.preventDefault()
      togglePlay()
    }
  }

  return (
    <dialog
      ref={dialog}
      class="player"
      aria-label={reel.title}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
      onKeyDown={onKeyDown}
    >
      <div class="phone">
        <canvas ref={canvas} {...STORY} role="img" aria-label={words} />
        <p class="unseen" role="status">
          {!isPlaying && words}
        </p>
        <div class="bars" ref={bars} aria-hidden="true">
          {reel.shots.map((shot) => (
            <b key={shot.id}>
              <i />
            </b>
          ))}
        </div>
        <button class="pause" aria-label={isPlaying ? 'Pause' : 'Play'} onClick={togglePlay}>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d={isPlaying ? PAUSE_ICON : PLAY_ICON} />
          </svg>
        </button>
        <TapArea label="Previous" onTap={() => goTo(index - 1)} hold={hold} release={release} />
        <TapArea label="Next" onTap={() => goTo(index + 1)} hold={hold} release={release} />
      </div>
      <SharePanel reel={reel} onClose={close} />
    </dialog>
  )
}

type TapAreaProps = {
  label: 'Previous' | 'Next'
  onTap: () => void
  hold: () => void
  release: () => void
}

function TapArea({ label, onTap, hold, release }: TapAreaProps) {
  const pressedAt = useRef(0)
  const wasLongPress = useRef(false)

  return (
    <button
      class={`tap ${label.toLowerCase()}`}
      aria-label={label}
      onPointerDown={() => {
        pressedAt.current = performance.now()
        hold()
      }}
      onPointerUp={() => {
        wasLongPress.current = performance.now() - pressedAt.current > LONGEST_TAP
        release()
      }}
      onPointerLeave={release}
      onPointerCancel={release}
      onClick={() => {
        if (!wasLongPress.current) onTap()
        wasLongPress.current = false
      }}
    />
  )
}

/**
 * A dialog that grows out of an element and fades away. The browser gives the keyboard
 * back to the button that opened it.
 */
function useGrowingDialog(from: Element, onClose: () => void) {
  const dialog = useRef<HTMLDialogElement>(null)
  const phoneOf = (element: HTMLDialogElement) => element.querySelector('.phone')!

  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()

    if (!prefersCalm.matches) growFrom(phoneOf(element), from)

    return () => element.close()
  }, [])

  const close = () => {
    if (prefersCalm.matches) return onClose()

    const timing = { duration: 160, easing: 'ease-out', fill: 'forwards' } as const
    const fade = dialog.current!.animate([{ opacity: 1 }, { opacity: 0 }], timing)

    phoneOf(dialog.current!).animate([{ transform: 'none' }, { transform: 'scale(0.92)' }], timing)
    fade.finished.then(onClose, onClose)
  }

  return { dialog, close }
}

function growFrom(element: Element, from: Element) {
  const end = element.getBoundingClientRect()
  const start = from.getBoundingClientRect()
  const x = start.left + start.width / 2 - end.left - end.width / 2
  const y = start.top + start.height / 2 - end.top - end.height / 2
  const scale = Math.max(0.12, start.width / end.width)

  element.animate(
    [
      { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 0.4 },
      { opacity: 1, offset: 0.4 },
      { transform: 'none', opacity: 1 },
    ],
    { duration: 420, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
  )
}
