/**
 * Writes what the video and the gallery need from the app: the sample
 * numbers, the font, and the screenshots.
 */
import { copyFileSync, cpSync, mkdirSync, writeFileSync } from 'node:fs'
import { billFacts, cardFacts } from '../src/reports/facts.ts'
import { REVIEW } from '../web/demo/review.ts'
import { demoWithYear } from '../web/demo/year.ts'

const FONT = 'readme-squish.woff2'
const { fights, style, unanswered } = REVIEW
const { bill } = demoWithYear()

const facts = {
  chat: cardFacts(REVIEW),
  bill: billFacts(bill),
  idleServers: bill.all.idle.length,
  stopped: fights.stopped,
  refused: fights.refused,
  again: style.repeated[0],
  question: unanswered[0],
}

mkdirSync('public', { recursive: true })
copyFileSync(`../fonts/${FONT}`, `public/${FONT}`)
cpSync('../assets/screenshots', 'public/screenshots', { recursive: true })
writeFileSync('src/facts.json', JSON.stringify(facts))
