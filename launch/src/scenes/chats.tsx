import { MOODS } from '../../../web/ui/moods.ts'
import { CornerBuddy } from '../buddy.tsx'
import { Bubble, bubbleCorners, Chat, Typing } from '../chat.tsx'
import { mono, PAPER } from '../look.ts'
import { move, useTime } from '../motion.ts'
import { facts, WORDS } from '../story.ts'
import { Fade } from '../text.tsx'

const TYPED_AT = 1

export const Talk = () => (
  <Chat right={<CornerBuddy type="Dry texter" from={1.05} size={500} />}>
    <Typing from={0.25} until={TYPED_AT} />
    {useTime() >= TYPED_AT && (
      <Bubble from={TYPED_AT} loud={150}>
        {WORDS.talk}
      </Bubble>
    )}
  </Chat>
)

export const Wait = () => (
  <Chat>
    <WaitingTime text={WORDS.wait.agent} part={WORDS.wait.agentPart} from={0.2} until={0.7} />
    <WaitingTime text={WORDS.wait.you} part={1} from={1.15} until={3.7} isRound />
  </Chat>
)

type WaitingTimeProps = {
  text: string

  /** How much of the bar this time fills. All bars have the same scale. */
  part: number
  from: number
  until: number
  isRound?: boolean
}

function WaitingTime({ text, part, from, until, isRound }: WaitingTimeProps) {
  const time = useTime()

  return (
    <div style={{ marginBottom: 34 }}>
      <Bubble from={from} loud={94} style={{ padding: '34px 52px 24px' }}>
        {text}
      </Bubble>
      <div
        style={{
          height: 54,
          borderRadius: 27,
          marginTop: 30,
          overflow: 'hidden',
          background: 'color-mix(in srgb, currentColor 14%, transparent)',
          opacity: move(time, [from + 0.1, from + 0.4], [0, 1]),
        }}
      >
        <div
          style={{
            height: 54,
            borderRadius: isRound ? 27 : 0,
            background: 'currentColor',
            width: `${100 * move(time, [from + 0.3, until], [0, part])}%`,
          }}
        />
      </div>
    </div>
  )
}

export const Stops = () => (
  <Chat right={<StopMessages count={facts.stopped} />}>
    <Bubble from={0.2} loud={150} style={{ maxWidth: 1080 }}>
      {WORDS.stops}
    </Bubble>
    <Bubble from={2}>{WORDS.refused}</Bubble>
  </Chat>
)

/** One message for each time that you stopped the agent. */
const StopMessages = ({ count }: { count: number }) => (
  <div
    style={{
      position: 'absolute',
      right: 100,
      top: 90,
      width: 560,
      display: 'flex',
      flexWrap: 'wrap',
      gap: 18,
      justifyContent: 'flex-end',
    }}
  >
    {Array.from({ length: count }, (_, i) => i).map((number) => (
      <Bubble
        key={number}
        isMine
        from={0.5 + number * 0.09}
        style={{
          background: MOODS['Control freak'].ink,
          color: PAPER,
          padding: '18px 40px',
          borderRadius: bubbleCorners(40, true),
          fontSize: 40 + (number % 3) * 8,
        }}
      >
        stop
      </Bubble>
    ))}
  </div>
)

export function LeftOnRead() {
  const { from, said, note, open } = WORDS.question

  return (
    <Chat right={<CornerBuddy type="Ghost" from={0.5} size={470} />}>
      <Bubble from={0.2} loud={124} style={{ maxWidth: 1330 }}>
        {WORDS.read}
      </Bubble>
      <Bubble from={1.3} style={{ width: 1090, fontSize: 42, fontWeight: 500 }}>
        <b>{from}</b>
        <p style={{ margin: '14px 0 22px' }}>“{said}”</p>
        <Fade from={2.2}>
          <p style={{ margin: '0 0 16px' }}>{note}</p>
          <span
            style={{
              display: 'inline-block',
              background: MOODS['Low drama'].ink,
              color: PAPER,
              borderRadius: 50,
              padding: '16px 40px',
              font: mono(40, 1.3),
            }}
          >
            {open}
          </span>
        </Fade>
      </Bubble>
    </Chat>
  )
}
