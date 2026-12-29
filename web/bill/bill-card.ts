import type { BillFacts } from '../../src/reports/facts.ts'
import { AGENTS } from '../../src/shared/agents.ts'
import {
  count,
  dateRange,
  large,
  percent,
  plural,
  price,
  shortDate,
} from '../../src/shared/format.ts'
import { type Ctx, drawText, posterSizeFor } from '../drawing/canvas.ts'
import { CARD } from '../share/card.ts'
import type { Post } from '../share/reel.ts'
import { COMMAND } from '../ui/project.ts'

const { width: W, height: H } = CARD
const GROUND = '#7cc6c3'
const INK = '#0e3136'
const PAPER = { left: 110, right: W - 110, top: 70, bottom: H - 130 }
const LEFT = PAPER.left + 70
const RIGHT = PAPER.right - 70
const TOOTH = 30
const MAX_AGENTS = 3

export function billLines(facts: BillFacts): [name: string, value: string][] {
  const { tokens, cached, subagents, atOnce, mcpRequests, mcpServers } = facts

  const lines: [string, string | false][] = [
    ['Tokens', large(tokens)],
    ['Read more than once', cached > 0 && percent(cached, tokens)],
    ['Subagents', subagents > 0 && count(subagents)],
    ['Agents at the same time', atOnce > 1 && `up to ${count(atOnce)}`],
    ['MCP servers', mcpServers > 0 && count(mcpServers)],
    ['MCP calls', mcpRequests > 0 && count(mcpRequests)],
  ]

  return lines.filter((line): line is [string, string] => line[1] !== false)
}

export function drawBillCard(ctx: Ctx, facts: BillFacts) {
  const agents = facts.agents.filter(({ tokens }) => tokens > 0)

  ctx.fillStyle = GROUND
  ctx.fillRect(0, 0, W, H)
  drawPaper(ctx)

  const center = { color: INK, align: 'center' } as const

  drawText(ctx, 'My agents’ bill', W / 2, 208, { ...center, size: 84, isPoster: true, width: 700 })

  const [first] = agents
  const source =
    first && agents.length === 1 ? dateRange(first) : 'From the chats still on my computer'

  drawText(ctx, source, W / 2, 262, { ...center, size: 34, weight: 500 })

  let y = 350

  const row = (name: string, value: string) => {
    drawText(ctx, name, LEFT, y, { size: 38, weight: 500, color: INK, width: 560 })
    drawText(ctx, value, RIGHT, y, { size: 38, weight: 700, color: INK, align: 'right' })
    y += 58
  }

  drawCut(ctx, 300)

  for (const agent of agents.toSorted((a, b) => b.usd - a.usd).slice(0, MAX_AGENTS)) {
    const { name } = AGENTS[agent.agent]
    const cost = agent.priced ? price(agent) : 'No price'
    row(agents.length > 1 ? `${name}, since ${shortDate(agent.since)}` : name, cost)
  }

  drawCut(ctx, y - 20)

  const total = price(facts)
  const size = posterSizeFor(ctx, total, RIGHT - LEFT, 230)

  y += 30 + size * 0.7
  drawText(ctx, total, W / 2, y, { ...center, size, isPoster: true })
  drawText(ctx, 'at API prices', W / 2, y + 82, { ...center, size: 36, weight: 500 })
  drawCut(ctx, y + 118)
  y += 178

  for (const [name, value] of billLines(facts)) row(name, value)

  drawText(ctx, COMMAND, W / 2, H - 46, { ...center, size: 46, weight: 700 })
}

function drawPaper(ctx: Ctx) {
  const { left, right, top, bottom } = PAPER
  const teeth = Math.round((right - left) / (2 * TOOTH))
  const width = (right - left) / teeth

  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.moveTo(left, top + TOOTH / 2)

  for (let i = 0; i < teeth; i++) {
    ctx.lineTo(left + (i + 0.5) * width, top - TOOTH / 2)
    ctx.lineTo(left + (i + 1) * width, top + TOOTH / 2)
  }

  ctx.lineTo(right, bottom)

  for (let i = teeth; i > 0; i--) {
    ctx.lineTo(left + (i - 0.5) * width, bottom + TOOTH)
    ctx.lineTo(left + (i - 1) * width, bottom)
  }

  ctx.fill()
}

function drawCut(ctx: Ctx, y: number) {
  ctx.save()
  ctx.strokeStyle = INK
  ctx.lineWidth = 4
  ctx.setLineDash([14, 12])
  ctx.beginPath()
  ctx.moveTo(LEFT, y)
  ctx.lineTo(RIGHT, y)
  ctx.stroke()
  ctx.restore()
}

export function billPost(facts: BillFacts): Post {
  const { tokens, subagents } = facts
  const crew = subagents ? ` and ${plural(subagents, 'subagent')}` : ''

  return {
    name: 'bill',
    drawCard: (ctx) => drawBillCard(ctx, facts),
    words: `My coding agents sent me the bill: ${price(facts)} at API prices, for ${large(tokens)} tokens${crew}. What is yours?\n\n${COMMAND} bill`,
    link: SITE,
  }
}
