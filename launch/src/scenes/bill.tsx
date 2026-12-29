import { AbsoluteFill } from 'remotion'
import { AGENTS } from '../../../src/shared/agents.ts'
import { price } from '../../../src/shared/format.ts'
import { TYPE_NAMES } from '../../../src/shared/labels.ts'
import { billLines } from '../../../web/bill/bill-card.ts'
import { MOODS } from '../../../web/ui/moods.ts'
import { Buddy } from '../buddy.tsx'
import { Bubble } from '../chat.tsx'
import { PAPER, poster, TEXT_FAMILY } from '../look.ts'
import { glide, move, pop, useTime } from '../motion.ts'
import { facts, WORDS } from '../story.ts'
import { Fade, Lift } from '../text.tsx'

const { bill } = facts
const { ink } = MOODS['Mixed signals']
const CUT = `5px dashed ${ink}`
const TOOTH = 34
const PAPER_WIDTH = 720
const TOTAL_AT: [from: number, to: number] = [1.1, 2.6]

export function Bill() {
  const time = useTime()
  const [first, second] = WORDS.bill.title

  return (
    <AbsoluteFill style={{ fontFamily: TEXT_FAMILY }}>
      <div style={{ position: 'absolute', left: 110, top: 210, font: poster(172, 0.95) }}>
        <Lift from={0.15}>{first}</Lift>
        <Lift from={0.3}>{second}</Lift>
      </div>
      <Bubble from={3.7} loud={60} style={{ position: 'absolute', left: 110, bottom: 190 }}>
        {WORDS.bill.idle}
      </Bubble>
      <div
        style={{
          position: 'absolute',
          right: 130,
          top: 70,
          width: PAPER_WIDTH,
          rotate: '2deg',
          translate: `0 ${glide(time, [0.3, 1.5], [1080, 0])}px`,
        }}
      >
        <Receipt total={bill.usd * glide(time, TOTAL_AT, [0, 1])} />
      </div>
    </AbsoluteFill>
  )
}

const Receipt = ({ total }: { total: number }) => (
  <div
    style={{
      background: PAPER,
      color: ink,
      padding: '66px 58px 70px',
      font: `500 35px/1.62 ${TEXT_FAMILY}`,
      fontVariantNumeric: 'tabular-nums',
      mask: tornEnds,
    }}
  >
    <div style={{ font: poster(100), textAlign: 'center' }}>{WORDS.bill.paper}</div>
    <div style={{ borderTop: CUT, marginTop: 22, paddingTop: 16 }}>
      {bill.agents.map((cost) => (
        <Line key={cost.agent} name={AGENTS[cost.agent].name} value={price(cost)} />
      ))}
    </div>
    <div style={{ borderTop: CUT, marginTop: 16, paddingTop: 34, textAlign: 'center' }}>
      <div style={{ font: poster(190, 0.82) }}>
        {price({ ...bill, usd: Math.round(total) || 0 })}
      </div>
      {WORDS.bill.note}
    </div>
    <div style={{ borderTop: CUT, marginTop: 18, paddingTop: 16 }}>
      {billLines(bill).map(([name, value]) => (
        <Line key={name} name={name} value={value} />
      ))}
    </div>
  </div>
)

const Line = ({ name, value }: { name: string; value: string }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
    <span>{name}</span>
    <b>{value}</b>
  </div>
)

const tornEnds = `conic-gradient(from 135deg at top, #0000, #000 1deg 89deg, #0000 90deg) top / ${TOOTH}px 51% repeat-x, conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) bottom / ${TOOTH}px 51% repeat-x`

export function Crew() {
  const time = useTime()

  return (
    <AbsoluteFill style={{ padding: '84px 90px', fontFamily: TEXT_FAMILY }}>
      <div style={{ font: poster(124, 0.98), whiteSpace: 'nowrap' }}>
        <Lift from={0.1}>{WORDS.crew[0]}</Lift>
        <Lift from={0.25}>{WORDS.crew[1]}</Lift>
      </div>
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignContent: 'center',
          gap: '0 6px',
        }}
      >
        {Array.from({ length: bill.atOnce }, (_, i) => i).map((number) => (
          <Buddy
            key={number}
            type={TYPE_NAMES[number % TYPE_NAMES.length]!}
            size={262}
            style={{
              marginInline: -27,
              scale: String(pop(time, 0.45 + number * 0.08)),
              translate: `0 ${Math.sin(time * 5 + number) * 8 * move(time, [1.6, 2], [0, 1])}px`,
            }}
          />
        ))}
      </div>
      <Fade from={1.9} style={{ fontSize: 50, fontWeight: 600 }}>
        {WORDS.crewNote}
      </Fade>
    </AbsoluteFill>
  )
}
