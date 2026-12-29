/**
 * Prints the year from the app itself, in UTC, for check/year.py. It keeps
 * private text out of the output.
 */
import { defaultRoots } from '../src/logs/folders.ts'
import { loadSessions } from '../src/logs/load.ts'
import { promptsOf } from '../src/logs/typed-history.ts'
import { yearOf } from '../src/reports/year.ts'

process.env.TZ = 'UTC'

const [now, year] = process.argv.slice(2).map(Number) as [number, number]

const roots = defaultRoots()
const { sessions } = await loadSessions(roots)
const report = yearOf(await promptsOf(roots, sessions), sessions, now, year)

if (!report) throw new Error(`No messages in ${year}`)

const { first, habits, projects, label, partial, zone, ...numbers } = report

const largestFolders = projects.top.map((folder) => [
  folder.prompts,
  folder.days,
  folder.first,
  folder.last,
])

const output = {
  ...numbers,
  first: first.at,
  folders: [projects.count, projects.all, largestFolders, projects.left.length],
}

console.log(JSON.stringify(output))
