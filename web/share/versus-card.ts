import type { CardFacts } from '../../src/reports/facts.ts'
import { AGENTS } from '../../src/shared/agents.ts'
import { type Round, verdict, versus } from '../../src/shared/versus.ts'
import { drawBuddy } from '../drawing/buddy.ts'
import { type Ctx, drawText, fillPill, posterFont, splitLines } from '../drawing/canvas.ts'
import { bodyOn } from '../ui/moods.ts'
import { COMMAND } from '../ui/project.ts'
import { CARD } from './card.ts'

const { width: W, height: H } = CARD
const GROUND = '#ffd84f'
const INK = '#2a1238'
const WORSE = '#e2345b'
const CENTER = { color: INK, align: 'center' } as const
const TITLE = { size: 74, lineHeight: 80 }

export function drawVersus(ctx: Ctx, you: CardFacts, friend: CardFacts) {
  const rounds = versus(you, friend)

  ctx.fillStyle = GROUND
  ctx.fillRect(0, 0, W, H)

  const title = splitLines(ctx, verdictFromYou(rounds), W - 140, posterFont(TITLE.size))

  for (const [i, line] of title.entries()) {
    const style = { ...CENTER, size: TITLE.size, isPoster: true, width: W - 120 }
    drawText(ctx, line, W / 2, 120 + i * TITLE.lineHeight, style)
  }

  const top = 110 + title.length * TITLE.lineHeight
  drawPerson(ctx, 'Me', you, 270, top)
  drawPerson(ctx, 'My friend', friend, W - 270, top)

  const firstRow = top + 372
  const rowHeight = Math.min(146, (H - 90 - firstRow) / rounds.length)

  for (const [i, round] of rounds.entries()) drawRound(ctx, round, firstRow + i * rowHeight)

  drawText(ctx, COMMAND, W / 2, H - 34, { ...CENTER, size: 38, weight: 700, width: W - 100 })
}

const verdictFromYou = (rounds: Round[]) =>
  verdict(rounds)
    .replace("You're the", "I'm the")
    .replace("You're both", "We're both")
    .replace('Your friend', 'My friend')

function drawPerson(ctx: Ctx, name: string, { type, agent }: CardFacts, x: number, top: number) {
  const about = `${type}, ${AGENTS[agent].name}`

  drawBuddy(ctx, { type, x, y: top + 110, scale: 0.86, body: bodyOn(GROUND, type), line: INK })
  drawText(ctx, name, x, top + 282, { ...CENTER, size: 46, weight: 700 })
  drawText(ctx, about, x, top + 330, { ...CENTER, size: 34, weight: 500, width: 460 })
}

function drawRound(ctx: Ctx, { title, you, friend, worse }: Round, y: number) {
  const width = W / 2 - 85

  const drawValue = (value: string, x: number, isWorse: boolean) => {
    fillPill(ctx, { x, y: y + 56, w: width, h: 74 }, isWorse ? WORSE : '#fff')

    drawText(ctx, value, x + width / 2, y + 107, {
      size: 42,
      weight: 700,
      color: isWorse ? '#fff' : INK,
      align: 'center',
      width: width - 45,
    })
  }

  drawText(ctx, title, W / 2, y + 40, { ...CENTER, size: 34, weight: 500 })
  drawValue(you, 70, worse === 'you')
  drawValue(friend, W / 2 + 15, worse === 'friend')
}
