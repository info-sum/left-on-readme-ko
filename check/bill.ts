/** Prints the bill of the app, in UTC, for check/bill.py. */
import { defaultRoots } from '../src/logs/folders.ts'
import { loadSessions } from '../src/logs/load.ts'
import { billsOf } from '../src/metrics/bill.ts'

process.env.TZ = 'UTC'

const { sessions } = await loadSessions(defaultRoots())

console.log(JSON.stringify(billsOf(sessions, Number(process.argv[2]))))
