import type { CSSProperties, ReactNode } from 'react'
import { AbsoluteFill } from 'remotion'
import { Buddy } from './buddy.tsx'
import { PAPER, poster, TEXT_FAMILY, text } from './look.ts'
import { pop, useTime } from './motion.ts'
import { facts, WORDS } from './story.ts'

const DOTS = [0, 1, 2]

/** The corner that points at the person who speaks is almost square. */
export const bubbleCorners = (radius: number, isMine?: boolean) =>
  `${radius}px ${radius}px ${isMine ? 12 : radius}px ${isMine ? radius : 12}px`

type BubbleProps = {
  from: number
  isMine?: boolean

  /** The size of the letters, for a message in the font of the posters. */
  loud?: number
  children: ReactNode
  style?: CSSProperties
}

export function Bubble({ from, isMine, loud, children, style }: BubbleProps) {
  const size = pop(useTime(), from)

  return (
    <div
      style={{
        alignSelf: isMine ? 'flex-end' : 'flex-start',
        width: 'fit-content',
        transformOrigin: isMine ? '100% 100%' : '0 100%',
        scale: String(0.6 + 0.4 * size),
        opacity: Math.min(1, size * 2),
        background: PAPER,
        borderRadius: bubbleCorners(loud ? 64 : 46, isMine),
        padding: loud ? '46px 62px 34px' : '26px 44px',
        font: loud ? poster(loud, 0.98) : text(46, 1.35),
        ...style,
      }}
    >
      {children}
    </div>
  )
}

export function Typing({ from, until }: { from: number; until: number }) {
  const time = useTime()
  if (time < from || time >= until) return null

  const opacityOf = (dot: number) =>
    0.35 + 0.65 * Math.max(0, Math.sin((time - from) * 9 - dot * 0.9))

  return (
    <Bubble from={from} style={{ display: 'flex', gap: 14, padding: '40px 46px' }}>
      {DOTS.map((dot) => (
        <i
          key={dot}
          style={{
            width: 22,
            height: 22,
            borderRadius: 11,
            background: 'currentColor',
            opacity: opacityOf(dot),
          }}
        />
      ))}
    </Bubble>
  )
}

export const Chat = ({ children, right }: { children: ReactNode; right?: ReactNode }) => (
  <AbsoluteFill style={{ padding: '74px 110px 96px', fontFamily: TEXT_FAMILY }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 26 }}>
      <div
        style={{
          width: 118,
          height: 118,
          borderRadius: '50%',
          background: PAPER,
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <Buddy type={facts.chat.type} size={122} />
      </div>
      <b style={{ fontSize: 46, fontWeight: 700, letterSpacing: '-0.015em' }}>{WORDS.agent}</b>
    </div>
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 26,
      }}
    >
      {children}
    </div>
    {right}
  </AbsoluteFill>
)
