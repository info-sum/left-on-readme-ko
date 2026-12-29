import { Fragment } from 'preact'
import type { Report } from '../../src/reports/review.ts'
import { ALL_NAMES } from '../../src/shared/agents.ts'
import { plural } from '../../src/shared/format.ts'
import { separator } from '../ui/blocks.tsx'
import { Command } from '../ui/copy-button.tsx'
import { damaged, unreadable } from './answers/methods.tsx'

export function Empty({ coverage }: Pick<Report, 'coverage'>) {
  const { folders, skipped, failed, badLines } = coverage

  return (
    <main class="empty">
      <h1>No chats yet</h1>
      <p class="lead">We found no saved conversations on this computer. We support {ALL_NAMES}.</p>
      <p>
        We looked in{' '}
        {folders.map((folder, i) => (
          <Fragment key={folder}>
            {separator(i, folders.length, ', and ')}
            <code>{folder}</code>
          </Fragment>
        ))}
        .
        {skipped > 0 &&
          ` We skipped ${plural(skipped, 'older session')}, because the log does not show who typed each message.`}
      </p>
      {failed > 0 && <p>{unreadable(failed)} Check the file format and permissions.</p>}
      {badLines > 0 && <p>{damaged(badLines)}</p>}
      <p>Send your agent a message, wait for the answer, and run this again:</p>
      <Command />
    </main>
  )
}
