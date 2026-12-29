import type { Session } from '../shared/types.ts'
import { readFirstVersion } from './opencode-v1.ts'
import { addSecondVersion } from './opencode-v2.ts'

export async function readOpencode(file: string): Promise<Session[]> {
  const db = await openDatabase(file)

  try {
    // Another program can lock the file for a moment.
    db.exec('PRAGMA busy_timeout = 3000')

    // One read snapshot keeps messages and their parts consistent while the agent writes.
    db.exec('BEGIN')

    const rows = db.prepare("select name from sqlite_master where type = 'table'").all()
    const tables = new Set(rows.map((row) => String(row.name)))
    if (!tables.has('session_v2')) return readFirstVersion(db, file)

    const hasFirstVersion = tables.has('message') && tables.has('session')

    return addSecondVersion(db, file, hasFirstVersion ? readFirstVersion(db, file) : [], tables)
  } finally {
    db.close()
  }
}

/** Node.js prints a warning when it loads its own SQLite module. */
async function openDatabase(file: string) {
  const { emitWarning } = process

  process.emitWarning = () => {}

  try {
    const { DatabaseSync } = await import('node:sqlite')
    return new DatabaseSync(file, { readOnly: true })
  } finally {
    process.emitWarning = emitWarning
  }
}
