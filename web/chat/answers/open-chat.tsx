import type { ComponentChildren } from 'preact'
import { useContext } from 'preact/hooks'
import type { Exchange } from '../../../src/reports/review.ts'
import { AGENTS } from '../../../src/shared/agents.ts'
import { Command } from '../../ui/copy-button.tsx'
import { Demo } from '../../ui/demo.ts'

export type OpenChat = Exchange & { isStopped: boolean }

export function Resume({ project, open }: Pick<Exchange, 'project' | 'open'>) {
  const isDemo = useContext(Demo)

  const help = () => {
    if (isDemo) return 'In your own review, you can copy a command here to resume the chat.'
    return open ? 'Run this in the project folder:' : 'No resume command available.'
  }

  return (
    <>
      <p class="open">
        {project && (
          <>
            Project: <strong>{project}</strong>.{' '}
          </>
        )}
        {help()}
      </p>
      {open && <Command text={open} />}
    </>
  )
}

const You = ({ children }: { children: ComponentChildren }) => (
  <p class="you">
    <b>You</b>
    {children}
  </p>
)

/**
 * What was said. It is hidden until the person clicks, so a screenshot does
 * not show private text by accident.
 */
export function Dialogue({ chat }: { chat: Exchange & { isStopped?: boolean } }) {
  const { agent, said, reply, repliedAt, isStopped } = chat
  const hasReply = repliedAt !== undefined

  return (
    <div class="chat">
      {/* A stopped answer has no text, so the last words are yours. */}
      {isStopped && !hasReply ? (
        said && <You>{said}</You>
      ) : (
        <p>
          <b>{AGENTS[agent].name}</b>
          {said || 'Finished without a text message.'}
        </p>
      )}
      {hasReply && <You>{reply || 'Sent a message without text.'}</You>}
      <Resume {...chat} />
    </div>
  )
}
