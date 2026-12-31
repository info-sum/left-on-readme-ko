import { join } from 'node:path'
import { cardFacts } from '../reports/facts.ts'
import type { Review } from '../reports/review.ts'
import { loadingLines } from '../shared/loading-lines.ts'
import { spinnerOff, spinnerOn } from './spinner-settings.ts'
import { confirm, fail, indented } from './terminal.ts'

/** Puts lines about you in the loading line of Claude Code. */
export async function changeLoadingLine(reviews: Review[], root: string, isAgreed: boolean) {
  const review = reviews.find(({ agent }) => agent === 'claude')

  if (!review) {
    return fail(
      'The loading line works only in Claude Code, and we found no conversations with it.',
    )
  }

  const lines = loadingLines(cardFacts(review))

  console.log(`
Claude Code will show these while it works:
${indented(lines.map((line) => `${line}…`))}

They replace the normal loading words in the terminal. We change one setting, spinnerVerbs, in ${join(root, 'settings.json')}.
To undo it: npx info-sum/left-on-readme-ko spinner off`)

  if (!(await confirm('Change the setting?', isAgreed))) return console.log('Nothing changed.')

  await spinnerOn(root, lines)
  console.log('Done. Start a new Claude Code session to see them.')
}

export async function restoreLoadingLine(root: string) {
  const isRestored = await spinnerOff(root)

  console.log(
    isRestored
      ? 'Your old loading line is back.'
      : 'Our lines are not in your Claude Code settings, so we changed nothing.',
  )
}
