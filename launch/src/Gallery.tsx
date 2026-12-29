import { AbsoluteFill, Img, staticFile } from 'remotion'
import { TYPE_NAMES, type Type } from '../../src/shared/labels.ts'
import { Buddy } from './buddy.tsx'
import { mono, PAPER, poster, SUN, TEXT_FAMILY } from './look.ts'
import { COMMAND } from './story.ts'
import { useFont } from './use-font.ts'

/** The size that Product Hunt asks for. */
export const GALLERY = { width: 1270, height: 760 }

type Card = { id: string; title: string; size: number; ground: string; buddy: Type }

export const CARDS: Card[] = [
  {
    id: 'review',
    title: 'How do you treat your agents?',
    size: 58,
    ground: SUN.ground,
    buddy: 'Ghost',
  },
  {
    id: 'bill',
    title: 'What they cost you',
    size: 92,
    ground: '#f9c6d9',
    buddy: 'Hot-headed',
  },
  {
    id: 'crew',
    title: 'Subagents and idle MCP servers',
    size: 61,
    ground: '#b8b2f2',
    buddy: 'Dry texter',
  },
  { id: 'read', title: 'What you left on read', size: 92, ground: '#f58a5b', buddy: 'Ghost' },
  {
    id: 'repeat',
    title: 'What you say again and again',
    size: 68,
    ground: SUN.ground,
    buddy: 'Broken record',
  },
  {
    id: 'compare',
    title: 'Your agents, side by side',
    size: 75,
    ground: '#f9c6d9',
    buddy: 'Mixed signals',
  },
  { id: 'year', title: 'Your year in 365 dots', size: 92, ground: '#a9d6ef', buddy: 'Oversharer' },
]

export function GalleryCard({ title, size, ground, buddy, id }: Card) {
  const isFontReady = useFont()
  if (!isFontReady) return null

  return (
    <AbsoluteFill style={{ background: ground, color: SUN.ink }}>
      <div
        style={{
          font: poster(size, 1),
          padding: '0 64px',
          height: 172,
          flexShrink: 0,
          display: 'grid',
          alignItems: 'center',
        }}
      >
        {title}
      </div>
      <Img
        src={staticFile(`screenshots/${id}.png`)}
        style={{
          width: 1142,
          marginLeft: 64,
          borderRadius: '26px 26px 0 0',
          boxShadow: `0 0 0 7px ${SUN.ink}`,
        }}
      />
      <Buddy
        type={buddy}
        size={196}
        style={{ position: 'absolute', right: 22, top: 32, rotate: '7deg' }}
      />
    </AbsoluteFill>
  )
}

const CROWD = TYPE_NAMES.slice(0, 6)

export function LastCard() {
  const isFontReady = useFont()
  if (!isFontReady) return null

  return (
    <AbsoluteFill style={{ background: SUN.ground, color: SUN.ink, fontFamily: TEXT_FAMILY }}>
      <div style={{ font: poster(98, 0.96), padding: '56px 64px 0' }}>
        It all stays on your computer.
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 30, padding: '26px 64px' }}>
        <div
          style={{
            background: SUN.ink,
            color: PAPER,
            borderRadius: 60,
            padding: '16px 38px',
            font: mono(34, 1.2),
          }}
        >
          {COMMAND}
        </div>
        <div style={{ fontSize: 28, fontWeight: 600 }}>Free, open source, no account.</div>
      </div>
      <Row types={CROWD} style={{ bottom: -58 }} />
    </AbsoluteFill>
  )
}

const Row = ({ types, style }: { types: Type[]; style: { bottom: number } }) => (
  <div
    style={{
      position: 'absolute',
      left: -40,
      right: -40,
      display: 'flex',
      justifyContent: 'center',
      ...style,
    }}
  >
    {types.map((type) => (
      <Buddy key={type} type={type} size={300} style={{ marginInline: -36 }} />
    ))}
  </div>
)
