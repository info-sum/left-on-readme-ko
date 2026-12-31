import type { CardFacts } from '../../src/reports/facts.ts'
import { AGENTS } from '../../src/shared/agents.ts'
import { duration, plural } from '../../src/shared/format.ts'
import { labelOf } from '../../src/shared/labels.ts'
import { drawBuddy } from '../drawing/buddy.ts'
import { type Ctx, drawText, fillPill } from '../drawing/canvas.ts'
import { drawHoliday } from '../drawing/holiday-scene.ts'
import { holiday } from '../ui/holiday.ts'
import { isDark, lineColor, MOODS } from '../ui/moods.ts'
import { COMMAND } from '../ui/project.ts'

export const CARD = { width: 1080, height: 1350 }
const { width: W, height: H } = CARD
const LEFT = 80
const WIDE = W - 2 * LEFT

export function drawCard(ctx: Ctx, facts: CardFacts) {
  const { type, agent, yourReply, agentReply } = facts
  const { ground, ink, body } = MOODS[type]
  const center = { color: ink, align: 'center' } as const

  ctx.fillStyle = ground
  ctx.fillRect(0, 0, W, H)

  const day = holiday()

  // A picture does not move, so it shows one moment of the holiday scene.
  if (day) drawHoliday(ctx, { day, ...CARD, top: -10, unit: 5, time: 3.1 })

  drawText(ctx, introduction(facts), W / 2, 112, { ...center, size: 44, weight: 500 })
  drawText(ctx, type, W / 2, 262, { ...center, size: 176, isPoster: true, width: W - 110 })

  const line = isDark(type) ? lineColor(type) : ink
  drawBuddy(ctx, { type, x: W / 2 - 6, y: 580, scale: 1.5, body, line })

  let y = 880

  if (yourReply !== undefined && agentReply !== undefined) {
    const slowest = Math.max(yourReply, agentReply)
    const agentText = `${AGENTS[agent].name} starts to answer in ${duration(agentReply)}`

    drawTime(ctx, { text: agentText, share: agentReply / slowest, y, ink, bar: ink })
    y += 122

    const yourText = `I reply in ${duration(yourReply)}`
    drawTime(ctx, { text: yourText, share: yourReply / slowest, y, ink, bar: body, hasEdge: true })
    y += 122
  }

  const rest = otherFacts(facts)
  if (rest) drawText(ctx, rest, LEFT, y + 6, { size: 40, weight: 500, color: ink, width: WIDE })

  drawText(ctx, COMMAND, W / 2, H - 56, { ...center, size: 44, weight: 700, width: WIDE })
}

function introduction({ type, agent }: CardFacts): string {
  const { name } = AGENTS[agent]
  if (type === 'Just met') return `Me and ${name}`

  return `With ${name}, ${labelOf(type, 'me').slice(0, -type.length).trim()}`
}

const otherFacts = ({ silence, fights }: CardFacts) =>
  [
    silence !== undefined && `Longest silence: ${duration(silence)}`,
    fights > 0 && plural(fights, 'fight'),
  ]
    .filter(Boolean)
    .join(', ')

type Time = { text: string; share: number; y: number; ink: string; bar: string; hasEdge?: boolean }

function drawTime(ctx: Ctx, { text, share, y, ink, bar, hasEdge }: Time) {
  const height = 34
  const track = { x: LEFT, y: y + 20, w: WIDE, h: height }

  drawText(ctx, text, LEFT, y, { size: 40, weight: 500, color: ink })
  ctx.globalAlpha = 0.16
  fillPill(ctx, track, ink)
  ctx.globalAlpha = 1

  // A very short time is a round dot, because a thin line does not look like a bar.
  fillPill(ctx, { ...track, w: Math.max(height, share * WIDE) }, bar)

  if (!hasEdge) return

  ctx.strokeStyle = ink
  ctx.lineWidth = 6
  ctx.stroke()
}

export function sentences(facts: CardFacts): string[] {
  const { agent, agentReply, yourReply, silence, fights, leftOnRead, forgot } = facts

  return [
    agentReply !== undefined &&
      `${AGENTS[agent].name} starts to answer in ${duration(agentReply)}.`,
    yourReply !== undefined && `I take ${duration(yourReply)}.`,
    silence !== undefined && `Once, I said nothing for ${duration(silence)}.`,
    fights > 0 && `We had ${plural(fights, 'fight')}.`,
    leftOnRead > 0 && `I left ${plural(leftOnRead, 'question')} on read.`,
    !!forgot && `Our chats got too long ${plural(forgot, 'time')}.`,
  ].filter((sentence) => sentence !== false)
}

/** The card in words, for people who cannot see it. */
export const cardAlt = (facts: CardFacts) =>
  [`${labelOf(facts.type, 'me')}.`, ...sentences(facts)].join(' ')
