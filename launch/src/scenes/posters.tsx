import { useLayoutEffect, useRef } from 'react'
import { AbsoluteFill } from 'remotion'
import { TYPE_NAMES } from '../../../src/shared/labels.ts'
import { drawLogo } from '../../../web/drawing/logo.ts'
import { MOODS } from '../../../web/ui/moods.ts'
import { Buddy, CornerBuddy } from '../buddy.tsx'
import { Bubble } from '../chat.tsx'
import { mono, poster, SUN, TEXT_FAMILY } from '../look.ts'
import { glide, move, pop, useTime } from '../motion.ts'
import { COMMAND, facts, WORDS } from '../story.ts'
import { Fade, Lift } from '../text.tsx'

export function Turn() {
  const time = useTime()
  const [first, second, last] = WORDS.turn

  return (
    <AbsoluteFill
      style={{ justifyContent: 'center', padding: '0 0 250px 110px', whiteSpace: 'nowrap' }}
    >
      <Lift from={0.1} style={{ font: poster(150) }}>
        {first}
      </Lift>
      <Lift from={1.1} style={{ font: poster(150) }}>
        {second}
      </Lift>
      <div
        style={{
          font: poster(172, 0.95),
          fontStretch: `${glide(time, [1.55, 2.4], [45, 125])}%`,
          opacity: time < 1.5 ? 0 : 1,
          marginTop: 12,
        }}
      >
        {last}
      </div>
      <CornerBuddy type="Ghost" from={1.9} size={400} style={{ right: 110, bottom: 26 }} />
    </AbsoluteFill>
  )
}

const LETTERS_PER_SECOND = 16

export function Terminal() {
  const time = useTime()
  const letters = Math.floor((time - 0.4) * LETTERS_PER_SECOND)
  const isRunning = time > 1.8

  return (
    <AbsoluteFill style={{ font: mono(72, 1.5, 500), justifyContent: 'center', paddingLeft: 250 }}>
      <div>
        <span style={{ opacity: 0.5 }}>$ </span>
        {COMMAND.slice(0, Math.max(0, letters))}
        {!isRunning && <Cursor />}
      </div>
      <div style={{ fontSize: 42, opacity: isRunning ? 0.75 : 0, marginTop: 8 }}>
        {WORDS.terminal}
      </div>
    </AbsoluteFill>
  )
}

const Cursor = () => (
  <span
    style={{
      display: 'inline-block',
      width: 38,
      height: 74,
      background: SUN.ground,
      verticalAlign: '-12px',
      marginLeft: 6,
    }}
  />
)

export function Again() {
  const { text, count } = facts.again
  const shown = Math.floor(move(useTime(), [0.15, 1.9], [0, count]))

  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          inset: '40px 60px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '14px 34px',
          alignContent: 'space-between',
          justifyContent: 'space-between',
          font: poster(101),
          fontStretch: '78%',
          opacity: 0.9,
        }}
      >
        {Array.from({ length: count }, (_, i) => i).map((number) => (
          <span key={number} style={{ opacity: number < shown ? 1 : 0 }}>
            {text}
          </span>
        ))}
      </div>
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
        <Bubble
          from={1.6}
          loud={116}
          style={{
            alignSelf: 'center',
            transformOrigin: '50% 50%',
            boxShadow: `0 0 0 14px ${MOODS['Broken record'].ink}`,
            textAlign: 'center',
            maxWidth: 1240,
          }}
        >
          {WORDS.again}
        </Bubble>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

/** "Just met" is not a judgement, so it is not in the row. */
const JUDGEMENTS = TYPE_NAMES.filter((type) => type !== 'Just met')

export function Labels() {
  const time = useTime()

  return (
    <AbsoluteFill style={{ padding: '80px 90px', fontFamily: TEXT_FAMILY }}>
      <div style={{ font: poster(104), whiteSpace: 'nowrap' }}>
        <Lift from={0.1}>{WORDS.labels[0]}</Lift>
        <Lift from={0.9}>{WORDS.labels[1]}</Lift>
      </div>
      <div
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
          gap: '10px 20px',
          alignContent: 'end',
        }}
      >
        {JUDGEMENTS.map((type, i) => (
          <div
            key={type}
            style={{
              textAlign: 'center',
              scale: String(pop(time, 0.35 + i * 0.09)),
              font: poster(40),
            }}
          >
            <Buddy type={type} size={290} style={{ marginBottom: -18 }} />
            <div>{type}</div>
          </div>
        ))}
      </div>
    </AbsoluteFill>
  )
}

export const Private = () => (
  <AbsoluteFill
    style={{ justifyContent: 'center', padding: '0 0 0 110px', fontFamily: TEXT_FAMILY }}
  >
    <div style={{ font: poster(172, 0.98) }}>
      <Lift from={0.1}>{WORDS.private[0]}</Lift>
      <Lift from={0.2}>{WORDS.private[1]}</Lift>
    </div>
    <Fade from={0.7} style={{ fontSize: 50, fontWeight: 600, marginTop: 34 }}>
      {WORDS.private[2]}
    </Fade>
    <CornerBuddy type="Just met" from={0.4} size={500} style={{ bottom: 40 }} />
  </AbsoluteFill>
)

export const End = () => (
  <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: TEXT_FAMILY }}>
    <Fade from={0.15}>
      <Logo />
    </Fade>
    <Fade
      from={0.4}
      style={{
        background: SUN.ink,
        color: SUN.ground,
        borderRadius: 99,
        padding: '26px 76px',
        font: mono(72, 1.2),
        marginTop: 40,
      }}
    >
      {COMMAND}
    </Fade>
    <Fade from={0.65} style={{ fontSize: 44, fontWeight: 600, marginTop: 44 }}>
      {WORDS.end}
    </Fade>
  </AbsoluteFill>
)

function Logo() {
  const canvas = useRef<HTMLCanvasElement>(null)

  useLayoutEffect(() => {
    drawLogo(canvas.current!.getContext('2d')!, 10, 20, 1480, SUN.ink)
  }, [])

  return <canvas ref={canvas} width={1500} height={320} style={{ width: 1200 }} />
}
