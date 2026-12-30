import { isMainThread } from 'node:worker_threads'
import { defaultRoots } from '../logs/folders.ts'
import { answerJobs, loadSessions } from '../logs/load.ts'
import { promptsOf } from '../logs/typed-history.ts'
import { billNumbers, cardFacts, yearNumbers } from '../reports/facts.ts'
import { reportOf } from '../reports/review.ts'
import { yearOf } from '../reports/year.ts'
import { ALL_NAMES } from '../shared/agents.ts'
import { readApp } from './assets.ts'
import { type Options, readOptions } from './options.ts'
import { printReview } from './print-review.ts'
import { serve } from './server.ts'
import { changeLoadingLine, restoreLoadingLine } from './spinner.ts'
import { fail, openBrowser, progressLine } from './terminal.ts'

// The same file also runs in the worker threads that read the logs.
if (isMainThread) await main().catch((error) => fail(error.message))
else answerJobs()

async function main() {
  const options = readOptions()
  if (!options) return

  const roots = defaultRoots()

  if (options.command === 'spinner off') return restoreLoadingLine(roots.claude)

  if (!options.isJson) {
    console.log(`Reading your saved ${ALL_NAMES} sessions on this computer.`)
  }

  const loaded = await loadSessions(roots, {
    onProgress: options.isJson ? undefined : progressLine.show,
    workerUrl: new URL(import.meta.url),
  })

  if (!options.isJson) progressLine.clear()

  const now = Date.now()
  const prompts = await promptsOf(roots, loaded.sessions, loaded.failed)
  const report = await reportOf(loaded, roots, now)
  const year = yearOf(prompts, loaded.sessions, now, options.year)

  if (options.isJson) {
    const numbers = {
      year: year && yearNumbers(year),
      bill: report.bill && billNumbers(report.bill),
      agents: report.reviews.map(cardFacts),
    }

    return console.log(JSON.stringify(numbers, null, 2))
  }

  printReview(report, year, options)

  if (options.command === 'spinner') {
    return changeLoadingLine(report.reviews, roots.claude, options.isAgreed)
  }

  await showPage({ ...report, year, friend: options.friend }, options)
}

async function showPage(data: unknown, { opensBrowser, command }: Options) {
  const served = await serve({ ...(await readApp()), data })
  const url = command === 'bill' ? `${served.url}#bill` : served.url

  console.log(`\nFull report: ${url}\nPress Ctrl+C to stop.`)

  if (opensBrowser) openBrowser(url)
}
