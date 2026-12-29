import type { HouseRules } from '../../../src/house-rules/messages.ts'
import type { Report, Review } from '../../../src/reports/review.ts'
import { AGENTS } from '../../../src/shared/agents.ts'
import { count, dateRange, plural } from '../../../src/shared/format.ts'
import type { Agent } from '../../../src/shared/types.ts'
import { type Children, More } from '../../ui/blocks.tsx'
import { reportUrl } from '../report-link.ts'
import { losesChats } from './coverage.tsx'

type MethodProps = Children & { title: string; agent: Agent }

const Method = ({ title, agent, children }: MethodProps) => (
  <>
    <h3>{title}</h3>
    {children}
    {REPOSITORY && (
      <p>
        <a
          href={reportUrl(REPOSITORY, VERSION, title, [AGENTS[agent].name])}
          target="_blank"
          rel="noreferrer"
        >
          This looks wrong
        </a>
      </p>
    )}
  </>
)

export function Methods({ review, rules }: { review: Review; rules?: HouseRules }) {
  const { agent, status, forgot, style, setup } = review
  const { name, fightsNote, logsForgetting } = AGENTS[agent]
  const { nice, swear, confused } = style.words

  return (
    <More label="How we count">
      <Method agent={agent} title="Your label">
        <p>
          {status.type}: {status.rule}.
        </p>
        <p>
          If more than one habit fits, the one furthest over its limit wins. We chose the limits. It
          is a joke about how you work with a tool, not a personality test or advice.
        </p>
      </Method>
      <Method agent={agent} title="Typical reply">
        <p>
          Your reply time starts when {name} finishes and ends with your next message in the same
          conversation. It includes sleep, other work, and finished tasks.
        </p>
        <p>
          The time for {name} ends with its first text or action, not when the work is done. Most
          logs save a text when it is complete, so {name} really started a little earlier.
        </p>
        <p>
          “Typical” is the median: half of the waits are shorter and half are longer. With fewer
          than 5 waits, we show each one.
        </p>
        <p>
          Not counted: messages you send while {name} works, commands that you run with !, stopped
          turns, and answers inside question forms. The longest silence does not include
          conversations that you never came back to.
        </p>
      </Method>
      <Method agent={agent} title="Fights">
        <p>
          A fight is one moment when you stopped {name} while it worked, or refused an action.
          Several refusals of one request count once. A refusal that also stops the work counts
          once.
        </p>
        <p>
          Not counted: errors, closed apps, blocks by your own rules or automatic mode, and question
          forms that you closed. We list refused plans separately and exclude them from the worst
          chat count.{fightsNote && ` ${fightsNote}`}
        </p>
      </Method>
      {logsForgetting && (
        <Method agent={agent} title="Chats that got too long">
          <p>
            We count each record that says a conversation was compacted.
            {forgot.asked > 0 && ` You asked for ${count(forgot.asked)} of these yourself.`}{' '}
            Subagents are not included.
          </p>
        </Method>
      )}
      <Method agent={agent} title="Questions and stopped work">
        <p>
          A question counts when the last finished message from {name} ends with a question or with
          answers to choose from, or asks you something in its last paragraph. You sent nothing
          after it, and at least 24 hours have passed. We miss some questions, so the real number
          can be higher. Stopped work counts when your stop is the last thing in the conversation,
          also after 24 hours.
        </p>
        <p>Maybe you finished the work somewhere else. The logs do not show that.</p>
      </Method>
      <Method agent={agent} title="How you write">
        <p>
          We checked {plural(style.messages, 'message')} that you sent. Times use this computer’s
          time zone. Each message counts once per list. We skip code, quotes, pasted blocks, and
          messages over 2,000 characters. The lists are English only.
        </p>
        <WordList title="Please or thanks" words={nice} />
        <WordList title="Swear words" words={swear} />
        <WordList title="Confused" words={confused} />
      </Method>
      {setup && (
        <Method agent={agent} title="Skills">
          <p>
            A skill counts as used when {name} or a subagent called it, you typed its command, or{' '}
            {name} opened its file. We check only personal skills and saved sessions, so review a
            skill before you remove it.
          </p>
          {setup.instructions && (
            <p>
              {name} loads up to {count(setup.instructions)} characters of your rules at the start
              of a session.
            </p>
          )}
        </Method>
      )}
      {rules && (
        <Method agent={rules.agent} title="House rules">
          <p>
            {AGENTS[rules.agent].name} used recent messages with at least 3 words and at most 500
            characters. Each suggestion quotes two different messages. We ignore spacing
            differences.{rules.dropped > 0 && ` We removed ${plural(rules.dropped, 'rule')}.`}
          </p>
        </Method>
      )}
    </More>
  )
}

const WordList = ({ title, words }: { title: string; words: readonly string[] }) => (
  <p>
    <b>{title}:</b> {words.join(', ')}
  </p>
)

export function WhatWeRead({
  report: { coverage, rules, reviews, retention },
}: {
  report: Report
}) {
  const { files, failed, automatic, skipped, badLines } = coverage

  return (
    <More label="What we read">
      <p>
        We read {plural(files - failed, 'saved session')}.
        {automatic > 0 &&
          ` ${plural(automatic, 'session')} came from subagents or automatic runs, so we did not count them as conversations.`}
      </p>
      {skipped > 0 && (
        <p>
          We skipped {plural(skipped, 'session')} because the log does not show who typed each
          message.
        </p>
      )}
      {failed > 0 && <p>{unreadable(failed)}</p>}
      {badLines > 0 && <p>{damaged(badLines)}</p>}
      {reviews.map((review) => (
        <p key={review.agent}>
          <b>{AGENTS[review.agent].name}:</b> {plural(review.conversations, 'conversation')},{' '}
          {dateRange(review)}.
          {losesChats(review.agent, retention) &&
            ` It deletes chats that you have not used for ${plural(retention[review.agent]!, 'day')}.`}
        </p>
      ))}
      <p>Normal chat apps, cloud sessions, and other computers are not included.</p>
      {rules && (
        <p>
          For the house rules, your own {AGENTS[rules.agent].name} read{' '}
          {plural(rules.read, 'message')} through your account.
        </p>
      )}
    </More>
  )
}

export const unreadable = (failed: number) =>
  `We could not read ${plural(failed, 'file or folder', 'files or folders')}.`

export const damaged = (badLines: number) => `We skipped ${plural(badLines, 'damaged line')}.`
