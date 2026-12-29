import type { RefObject } from 'preact'
import type { Question } from './bubbles.ts'

const PLACES = 4

export type Step = { id: string; label: string; onPick: (button: HTMLElement) => void }

type RepliesProps = {
  box: RefObject<HTMLDivElement | null>
  questions: Question[]
  step?: Step
  isExpanded: boolean
  onAsk: (id: string, button: HTMLElement) => void

  /** `visible` is how many questions were there before. */
  onExpand: (button: HTMLElement, visible: number) => void
}

export function Replies({ box, questions, step, isExpanded, onAsk, onExpand }: RepliesProps) {
  const places = step ? PLACES - 1 : PLACES
  const fits = isExpanded || questions.length <= places
  const visible = fits ? questions : questions.slice(0, places - 1)

  return (
    <div
      class="replies"
      ref={box}
      role="group"
      aria-label="Your reply"
      hidden={!questions.length && !step}
    >
      {visible.map(({ id, ask }) => (
        <button key={id} data-id={id} onClick={(event) => onAsk(id, event.currentTarget)}>
          {ask}
        </button>
      ))}
      {!fits && (
        <button
          key="more"
          data-id="more"
          onClick={(event) => onExpand(event.currentTarget, visible.length)}
        >
          Ask something else
        </button>
      )}
      {step && (
        <button
          key={step.id}
          data-id={step.id}
          class="step"
          onClick={(event) => step.onPick(event.currentTarget)}
        >
          {step.label}
        </button>
      )}
    </div>
  )
}
