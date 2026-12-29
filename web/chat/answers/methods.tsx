import type { ComponentChildren } from 'preact'
import { WORDS } from '../../../src/metrics/style.ts'
import type { Report, Review } from '../../../src/reports/review.ts'
import { AGENTS } from '../../../src/shared/agents.ts'
import { count, dateRange, plural } from '../../../src/shared/format.ts'
import { LIMITS } from '../../../src/shared/labels.ts'
import { More } from '../../ui/blocks.tsx'
import { reportUrl } from '../report-link.ts'
import { losesChats } from './coverage.tsx'

/** What an explanation can use. Without a review, the answer is about all agents together. */
type Context = { report: Report; review?: Review; name: string }

type Method = { title: string; Text: (context: Context) => ComponentChildren }

const Label = ({ review }: Context) => (
  <>
    {review && (
      <p>
        {review.status.type}: {review.status.rule}.
      </p>
    )}
    <p>
      Every agent uses the same rules. If more than one habit fits, the one furthest over its limit
      wins. We chose the limits. It is a joke about how you work with a tool, not a personality test
      or advice.
    </p>
    <ul>
      {Object.entries(LIMITS).map(([type, limit]) => (
        <li key={type}>
          <b>{type}:</b> {limit}
        </li>
      ))}
    </ul>
  </>
)

const Chats = () => (
  <p>
    A conversation counts when you typed at least one message in it. Subagents and automatic runs do
    not count. A resumed or copied conversation counts once.
  </p>
)

const Waits = ({ name }: Context) => (
  <>
    <p>
      Your reply time starts when {name} finishes and ends with your next message in the same
      conversation. It includes sleep, other work, and finished tasks.
    </p>
    <p>
      The time for {name} ends with its first text or action, not when the work is done. Most logs
      save a text when it is complete, so {name} really started a little earlier.
    </p>
    <p>
      “Typical” is the median: half of the waits are shorter and half are longer. With fewer than 5
      waits, we show each one.
    </p>
    <p>
      Not counted: messages you send while {name} works, commands that you run with !, stopped
      turns, and answers inside question forms.
    </p>
  </>
)

const Silence = ({ name }: Context) => (
  <p>
    The longest of all your reply times: from the moment {name} finished to your next message in the
    same conversation. Conversations that you never came back to are not included.
  </p>
)

const Fights = ({ review, name }: Context) => {
  const note = review && AGENTS[review.agent].fightsNote

  return (
    <>
      <p>
        A fight is one moment when you stopped {name} while it worked, or refused an action. Several
        refusals of one request count once. A refusal that also stops the work counts once.
      </p>
      <p>
        Not counted: errors, closed apps, blocks by your own rules or automatic mode, and question
        forms that you closed. We list refused plans separately and exclude them from the worst chat
        count.{note && ` ${note}`}
      </p>
    </>
  )
}

const Stops = () => (
  <p>
    How often you stopped each agent while it worked, divided by your conversations with it, times
    10. Refused actions are not included, because not every agent logs them.
  </p>
)

const Forgot = ({ review }: Context) => {
  const asked = review?.forgot.asked ?? 0

  return (
    <p>
      We count each record that says a conversation was compacted, which means that a summary
      replaced the older messages.
      {asked > 0 && ` You asked for ${count(asked)} of these yourself.`} Subagents are not included.
    </p>
  )
}

const OpenChats = ({ name }: Context) => (
  <>
    <p>
      A question counts when the last finished message from {name} ends with a question or with
      answers to choose from, or asks you something in its last paragraph. You sent nothing after
      it, and at least 24 hours have passed. We miss some questions, so the real number can be
      higher. Stopped work counts when your stop is the last thing in the conversation, also after
      24 hours.
    </p>
    <p>Maybe you finished the work somewhere else. The logs do not show that.</p>
  </>
)

const Manners = ({ review }: Context) => (
  <>
    <p>
      {review && `We checked ${plural(review.style.messages, 'message')} that you sent. `}
      Each message counts once per list. We skip code, quotes, pasted blocks, and messages over
      2,000 characters. The lists are English only.
      {!review && ' With fewer than 20 messages, we show no percentage.'}
    </p>
    <WordList title="Please or thanks" words={WORDS.nice} />
    <WordList title="Swear words" words={WORDS.swear} />
    <WordList title="Confused" words={WORDS.confused} />
  </>
)

const Repeats = () => (
  <p>
    We compare your messages of 40 characters or fewer, without commands such as /clear. Capitals,
    punctuation, and emoji are ignored, so “Continue!” and “continue” are the same. A message has to
    appear at least twice.
  </p>
)

const Hours = ({ report, review }: Context) => (
  <p>
    Each message you typed counts in the hour when you sent it
    {report.activity && `, in the time zone ${report.activity.zone}`}. If a resumed or copied chat
    repeats a message, it counts once.
    {!review && ' The median prompt is the number of words in the message in the middle.'}
  </p>
)

const DayAndNight = () => (
  <p>
    We count the words in every message you typed. “By day” is from 09:00 to 18:00 and “after
    midnight” is from 00:00 to 05:00, by this computer’s clock. The median is the message in the
    middle: half are shorter and half are longer. We only compare when each part has at least 10
    messages.
  </p>
)

const Skills = ({ name }: Context) => (
  <p>
    A skill counts once per conversation: when {name} called it, when you typed its command, or when{' '}
    {name} opened its file. Subagents are not included.
  </p>
)

const UnusedSkills = ({ review, name }: Context) => {
  const instructions = review?.setup?.instructions

  return (
    <>
      <p>
        We compare the personal skills on this computer with your saved chats. A skill counts as
        used when {name} or a subagent called it, you typed its command, or {name} opened its file.
        Deleted chats are missing, so review a skill before you remove it.
      </p>
      {instructions && (
        <p>
          {name} loads up to {count(instructions)} characters of your rules at the start of a
          session.
        </p>
      )}
    </>
  )
}

const Streak = () => (
  <p>
    A day counts when you typed at least one message between midnight and midnight, by this
    computer’s clock. We start at your first saved message. Today is not a missed day, because it is
    not over. Deleted chats can look like missed days.
  </p>
)

const Projects = () => (
  <p>
    A project is the folder that the log saves with a chat. We count the messages you typed there,
    without subagents and automatic runs. If two folders have the same name, the second one gets a
    number.
  </p>
)

const Price = ({ report }: Context) => (
  <>
    <p>
      Each answer in the log says how many tokens it used. We multiply them by the public API price
      of its model{report.bill && ` from ${report.bill.rates}`}. That covers all saved chats of the
      last 365 days, with subagents and automatic runs. An answer that is in the logs twice counts
      once.
    </p>
    <p>
      It is an estimate and not what you paid. It leaves out plans, discounts, and tool fees. A +
      means that some tokens have no known price.
    </p>
  </>
)

const Crew = () => (
  <p>
    We count the sessions that another session started in the last 365 days. An agent is at work
    between two saved steps that are at most 5 minutes apart. Longer steps are missed, so more of
    them could have worked at the same time.
  </p>
)

const Servers = () => (
  <p>
    We count every call to a tool of an MCP server in the last 365 days, also from subagents. We
    count the call, not if it worked.
  </p>
)

const WholeYear = () => (
  <p>
    We count the messages you typed in the calendar year, without commands such as /clear. Claude
    Code and Codex keep a separate list of them. For the other agents we use the saved chats, so
    deleted chats are missing.
  </p>
)

const Rules = ({ report: { rules } }: Context) =>
  rules && (
    <p>
      {AGENTS[rules.agent].name} used recent messages with at least 3 words and at most 500
      characters. Each suggestion quotes two different messages. We ignore spacing differences.
      {rules.dropped > 0 && ` We removed ${plural(rules.dropped, 'rule')}.`}
    </p>
  )

const METHODS = {
  label: { title: 'Your label', Text: Label },
  chats: { title: 'Conversations', Text: Chats },
  openChats: { title: 'Questions and stopped work', Text: OpenChats },
  waits: { title: 'Typical reply', Text: Waits },
  silence: { title: 'Longest silence', Text: Silence },
  fights: { title: 'Fights', Text: Fights },
  stops: { title: 'Stops', Text: Stops },
  forgot: { title: 'Chats that got too long', Text: Forgot },
  manners: { title: 'Words you use', Text: Manners },
  repeats: { title: 'Repeated messages', Text: Repeats },
  hours: { title: 'Hours', Text: Hours },
  dayAndNight: { title: 'Day and night', Text: DayAndNight },
  skills: { title: 'Skills', Text: Skills },
  unusedSkills: { title: 'Skills that never came up', Text: UnusedSkills },
  streak: { title: 'Days', Text: Streak },
  projects: { title: 'Projects', Text: Projects },
  price: { title: 'Price', Text: Price },
  crew: { title: 'Subagents', Text: Crew },
  servers: { title: 'MCP servers', Text: Servers },
  year: { title: 'The year', Text: WholeYear },
  rules: { title: 'House rules', Text: Rules },
} satisfies Record<string, Method>

export type MethodId = keyof typeof METHODS

type HowCountedProps = { method: MethodId; report: Report; review?: Review }

/** The explanation below an answer. Every agent uses the same calculation. */
export function HowCounted({ method, report, review }: HowCountedProps) {
  const { title, Text } = METHODS[method]
  const name = review ? AGENTS[review.agent].name : 'the agent'

  const agents = (review ? [review] : report.reviews).map(({ agent }) => AGENTS[agent].name)

  return (
    <More label="How is this counted?">
      <Text report={report} review={review} name={name} />
      {REPOSITORY && (
        <p>
          <a href={reportUrl(REPOSITORY, VERSION, title, agents)} target="_blank" rel="noreferrer">
            This looks wrong
          </a>
        </p>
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
