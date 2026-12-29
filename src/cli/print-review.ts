import type { Retention } from '../logs/retention.ts'
import { type BillFacts, billFacts, cardFacts } from '../reports/facts.ts'
import type { Report, Review } from '../reports/review.ts'
import type { Year } from '../reports/year.ts'
import { AGENT_IDS, AGENTS, list, settingsFile } from '../shared/agents.ts'
import { dateRange, large, plural, price } from '../shared/format.ts'
import type { Options } from './options.ts'
import { indented } from './terminal.ts'
import { verdictLines } from './verdict-lines.ts'
import { yearLines } from './year-lines.ts'

export function printReview(
  { reviews, coverage, bill, retention }: Report,
  year: Year | undefined,
  options: Options,
) {
  for (const review of reviews) printVerdict(review)
  if (year) console.log(`\n${indented(yearLines(year))}`)
  else if (options.year) console.log(`Found no messages from ${options.year}.`)
  if (bill) console.log(`\n${billLines(billFacts(bill)).join('\n')}`)
  for (const line of missingLines(reviews, retention)) console.log(line)

  if (reviews.length) return

  if (options.command === 'vs') {
    console.log('\nWe need a saved chat to compare you with your friend.')
  }

  console.log(
    year
      ? '\nYour agents kept the list of your messages, but no whole chats. So there is a year, and no review of each agent.'
      : `Found no conversations in ${list(coverage.folders, 'or')}.`,
  )
}

/** One row for each agent, because each one goes back to a different day. */
function billLines(facts: BillFacts): string[] {
  const { tokens, priced, subagents, atOnce, agents } = facts

  const rows = agents.map((agent) => [AGENTS[agent.agent].name, priceOf(agent), dateRange(agent)])

  if (agents.length > 1) rows.push(['Total', price(facts), ''])

  const lines = ['What your saved chats cost at API prices (a plan costs less):', ...table(rows)]
  const crew = subagents ? ` That includes ${plural(subagents, 'subagent')}.` : ''

  lines.push(`  ${large(tokens)} tokens.${crew}`)

  if (priced && priced < tokens) {
    lines.push(`  The + is for ${large(tokens - priced)} tokens that have no known price.`)
  }

  if (atOnce > 1) lines.push(`  At the busiest moment, ${atOnce} agents worked at the same time.`)

  return lines
}

function priceOf(cost: BillFacts['agents'][number]): string {
  if (!cost.tokens) return 'no tokens saved'
  return cost.priced ? price(cost) : 'no known price'
}

/** Columns with the same width. Prices are on the right of their column. */
function table(rows: string[][]): string[] {
  const widths = rows[0]!.map((_, i) => Math.max(...rows.map((row) => row[i]!.length)))

  return rows
    .map((row) =>
      row
        .map((cell, i) => (i === 1 ? cell.padStart(widths[i]!) : cell.padEnd(widths[i]!)))
        .join('   ')
        .trimEnd(),
    )
    .map((line) => `  ${line}`)
}

function missingLines(reviews: Review[], retention: Retention): string[] {
  return AGENT_IDS.flatMap((agent) => {
    const days = retention[agent]
    const { name, cleanup } = AGENTS[agent]
    if (!days || days >= 365 || !cleanup || !reviews.some((r) => r.agent === agent)) return []

    return [
      `\n${name} only keeps chats that you used in the last ${plural(days, 'day')}.`,
      `To make it keep a year from now on, put this in ${settingsFile(agent)}:`,
      `  ${cleanup.setting}`,
    ]
  })
}

function printVerdict(review: Review) {
  const chats = plural(review.conversations, 'conversation')
  console.log(`\n${AGENTS[review.agent].name}, after ${chats} from ${dateRange(review)}:`)
  console.log(indented(verdictLines(cardFacts(review))))
}
