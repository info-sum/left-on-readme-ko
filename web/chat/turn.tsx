import { clock } from '../../src/shared/format.ts'
import type { Question } from './bubbles.ts'
import { Message } from './message.tsx'
import { HELLO } from './script.tsx'
import type { Turn } from './use-conversation.ts'

type TurnViewProps = {
  turn: Turn
  question: Question
  isDemo?: boolean

  /** Only the newest question says "Read" or "Sent". */
  isNewest: boolean
  isTyping: boolean
}

export const TurnView = ({ turn, question, isDemo, isNewest, isTyping }: TurnViewProps) => (
  <section class="turn" data-turn={turn.id}>
    {turn.id === HELLO ? (
      <Introduction at={turn.sentAt} isDemo={isDemo} />
    ) : (
      <div class="mine">
        <p class="me">{question.ask}</p>
        <Receipt turn={turn} isNewest={isNewest} />
      </div>
    )}
    <div class="them">
      {question.bubbles.slice(0, turn.shown).map((bubble, i) => (
        <Message key={i} bubble={bubble} />
      ))}
      {isTyping && (
        <p class="bubble dots" key="dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </p>
      )}
    </div>
  </section>
)

const Introduction = ({ at, isDemo }: { at: number; isDemo?: boolean }) => (
  <div class="day">
    <p>Today {clock(at)}</p>
    {isDemo ? (
      <p>
        Demo with sample chats. Your files aren’t read.{' '}
        <a href="./" target="_top">
          Back to the site
        </a>
      </p>
    ) : (
      <p>
        This is not a live chat. Left on README wrote it from the sessions saved on your computer.
      </p>
    )}
  </div>
)

const Receipt = ({ turn, isNewest }: Pick<TurnViewProps, 'turn' | 'isNewest'>) => (
  <p class="receipt">
    {isNewest && turn.readAt ? (
      <span key="read">
        <b>Read</b> {clock(turn.readAt)}
      </span>
    ) : (
      <span key="sent">
        {isNewest && 'Sent '}
        {clock(turn.sentAt)}
      </span>
    )}
  </p>
)
