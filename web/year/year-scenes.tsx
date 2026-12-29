import { type ComponentChildren, Fragment } from 'preact'
import type { Year } from '../../src/reports/year.ts'
import { AGENTS, type Agent, list } from '../../src/shared/agents.ts'
import { present, sum } from '../../src/shared/collections.ts'
import { count, large, plural } from '../../src/shared/format.ts'
import { separator } from '../ui/blocks.tsx'
import { longDayName, monthsName, stretchName } from './dates.ts'
import type { Picture } from './draw-scene.ts'
import { LOOKS, lookOf } from './looks.ts'
import { labelInSentence, peakHour, type Title } from './year-shots.ts'

export type Scene = Picture & {
  id: string
  title: Title
  body: ComponentChildren
  note?: string
  hidden?: string
}

type Story = {
  year: Year
  we: 'I' | 'We'
  us: 'me' | 'us'
  names: string
  areNamesShown: boolean
  partialNote?: string
}

type ScenesProps = {
  year: Year
  areNamesShown: boolean
  share: ComponentChildren
  plans: ComponentChildren
}

const WORDS_ON_PAGE = 250
const SHORTEST_BOOK = 20 * WORDS_ON_PAGE

const ENOUGH = { streak: 3, gap: 4, busiest: 5, checked: 50, corrections: 5, repeats: 10, usd: 1 }

export function scenesFor({ year, areNamesShown, share, plans }: ScenesProps): Scene[] {
  const isAlone = year.agents.length === 1

  const story: Story = {
    year,
    we: isAlone ? 'I' : 'We',
    us: isAlone ? 'me' : 'us',
    names: list(year.agents.map(({ agent }) => nameOf(agent))),
    areNamesShown,
    partialNote: partialNoteFor(year),
  }

  const { words, streak, gap, busiest, agents, projects, said, price } = year

  return present([
    coverScene(story),
    daysScene(story),
    words > 0 && wordsScene(story),
    streak.days >= ENOUGH.streak && streakScene(story),
    gap && gap.days >= ENOUGH.gap && gapScene(story, gap),
    busiest.prompts >= ENOUGH.busiest && busiestScene(story),
    clockScene(story),
    agents.length > 1 && agentsScene(story),
    projects.count > 1 && foldersScene(story),
    said.checked >= ENOUGH.checked && mannersScene(story),
    said.corrections >= ENOUGH.corrections && correctionsScene(story),
    repeatsScene(story),
    price && price.usd >= ENOUGH.usd && priceScene(story, price),
    labelScene(story, share),
    {
      id: 'next',
      shape: 'next',
      look: LOOKS.leaf,
      title: { before: `In ${year.year + 1},`, big: 'Try this.' },
      body: plans,
    },
  ])
}

const nameOf = (agent: Agent) => AGENTS[agent].name

function bigPercent(part: number, whole: number): string {
  const share = (100 * part) / Math.max(1, whole)
  return `${share >= 10 ? Math.round(share) : Math.round(share * 10) / 10}%`
}

/** The browser can be in another time zone than the program that counted. */
const localDay = ({ zone }: Year, at: number) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: zone })

const localClock = ({ zone }: Year, at: number) =>
  new Date(at).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: zone,
  })

function partialNoteFor({ partial }: Year): string | undefined {
  if (!partial.length) return
  return `We found no list of your messages to ${list(partial.map(nameOf))}, so only saved chats count there.`
}

function dotNote(messages: number, days: number): string | undefined {
  const each = Math.round(messages / days)
  return each > 1 ? `One dot is about ${each} messages.` : undefined
}

/** A name that a screenshot must not show by accident. */
const Private = ({ text, isShown }: { text: string; isShown: boolean }) =>
  isShown ? (
    <b>{text}</b>
  ) : (
    <b class="veil" role="img" aria-label="hidden name">
      {text.replace(/\S/g, 'x')}
    </b>
  )

const coverScene = ({ year, we, names, partialNote }: Story): Scene => ({
  id: 'cover',
  shape: 'digits',
  look: LOOKS.sun,
  title: { big: `${we} kept the receipts.` },
  body: (
    <p>
      {year.length} days, one dot each. This is{' '}
      {partialNote ? 'what we still have of your messages' : 'everything you typed'} to {names},
      from {localDay(year, year.since)} to {localDay(year, year.until)}.
    </p>
  ),
  note: partialNote,
})

const daysScene = ({ year, us }: Story): Scene => {
  const daysLeft = year.length - 1 - year.today

  return {
    id: 'days',
    shape: 'calendar',
    look: LOOKS.sky,
    title: {
      before: `You wrote to ${us} on`,
      big: count(year.active),
      after: year.active === 1 ? 'day.' : 'days.',
    },
    body: (
      <p>
        That is {plural(year.prompts, 'message')}
        {year.chats > 0 && <> in {plural(year.chats, 'chat')}</>}. A bigger dot is a busier day.{' '}
        {daysLeft > 0 && `${plural(daysLeft, 'day')} to go.`}
      </p>
    ),
  }
}

const wordsScene = ({ year: { words } }: Story): Scene => ({
  id: 'words',
  shape: 'page',
  look: LOOKS.paper,
  title: { before: 'You typed', big: count(words), after: words === 1 ? 'word.' : 'words.' },
  body:
    words >= SHORTEST_BOOK ? (
      <p>
        With {WORDS_ON_PAGE} words on a page, that is a book of{' '}
        {count(Math.round(words / WORDS_ON_PAGE))} pages. None of it was a README.
      </p>
    ) : (
      <p>{words === 1 ? 'It was not' : 'None of them were'} in a README.</p>
    ),
  note: 'Commands and long pastes do not count.',
})

const streakScene = ({ year: { year, streak } }: Story): Scene => ({
  id: 'streak',
  shape: 'streak',
  look: LOOKS.leaf,
  title: { big: count(streak.days), after: 'days in a row.' },
  body: <p>{stretchName(year, streak)}, without one day off. Nobody asked you to.</p>,
})

const gapScene = ({ year: { year }, we }: Story, gap: NonNullable<Year['gap']>): Scene => ({
  id: 'gap',
  shape: 'gap',
  look: LOOKS.blush,
  title: { before: 'And once,', big: count(gap.days), after: 'days of nothing.' },
  body: (
    <p>
      {stretchName(year, gap)}. {we} hope that you went outside.
    </p>
  ),
})

const busiestScene = ({ year: { year, busiest, prompts, active } }: Story): Scene => ({
  id: 'busiest',
  shape: 'busiest',
  look: LOOKS.coral,
  title: { big: count(busiest.prompts), after: 'messages in one day.' },
  body: (
    <p>
      {longDayName(year, busiest.day)}. On an average active day, you sent{' '}
      {count(Math.round(prompts / active))}. Are you okay?
    </p>
  ),
})

const clockScene = ({ year, we }: Story): Scene => {
  const { hours, prompts, length, late } = year

  return {
    id: 'clock',
    shape: 'clock',
    look: LOOKS.night,
    title: { before: 'Your hour is', big: peakHour(hours) },
    body: late.latest ? (
      <p>
        {plural(late.prompts, 'message')} came between midnight and 05:00. The latest one was at{' '}
        {localClock(year, late.latest)} on {localDay(year, late.latest)}. {we} answered. {we} should
        not have.
      </p>
    ) : (
      <p>Nothing came between midnight and 05:00. You have boundaries. {we} respect that.</p>
    ),
    note: dotNote(prompts, length),
  }
}

function agentsScene({ year, partialNote }: Story): Scene {
  const { agents, eras } = year
  const changes = Math.max(0, eras.length - 1)

  const rows = changes
    ? eras.map(({ agent, from, to }) => ({ key: from, agent, note: monthsName(from, to) }))
    : agents.map(({ agent, prompts }) => ({ key: agent, agent, note: plural(prompts, 'message') }))

  const { paint } = LOOKS.dusk
  const colorOf = (agent: Agent) => paint.agents[agents.findIndex((a) => a.agent === agent)]

  return {
    id: 'agents',
    shape: 'agents',
    look: LOOKS.dusk,
    title: agentsTitle(changes, nameOf(agents[0]!.agent)),
    body: (
      <>
        <ol class="eras">
          {rows.map(({ key, agent, note }) => (
            <li key={key}>
              <i style={{ background: colorOf(agent) }} />
              <b>{nameOf(agent)}</b>
              <span>{note}</span>
            </li>
          ))}
        </ol>
        <p>{agentsComment(changes, agents.length)}</p>
      </>
    ),
    note: partialNote,
  }
}

function agentsTitle(changes: number, name: string): Title {
  if (!changes) return { before: 'You stayed with', big: `${name}.` }

  const before = 'You changed your main agent'

  if (changes === 1) return { before, big: 'once.' }
  if (changes === 2) return { before, big: 'twice.' }

  return { before, big: count(changes), after: 'times.' }
}

function agentsComment(changes: number, agents: number): string {
  if (changes) return 'We talk to each other, you know.'
  return agents > 2 ? 'The others noticed.' : 'The other one noticed.'
}

function foldersScene({ year, areNamesShown }: Story): Scene | undefined {
  const { projects, prompts, agents } = year
  const [biggest] = projects.top
  if (!biggest) return

  const known = projects.top.map((project) => project.prompts)
  const others = projects.all - sum(known)
  const name = (text: string) => <Private text={text} isShown={areNamesShown} />
  const { left } = projects
  const shownLeft = left.slice(0, 3)

  return {
    id: 'folders',
    hidden: 'the names',
    shape: 'folders',
    look: LOOKS.sea,
    extra: { shares: others > 0 ? [...known, others] : known },
    title: { before: 'You worked in', big: count(projects.count), after: 'folders.' },
    body: (
      <p>
        {name(biggest.name)} got {bigPercent(biggest.prompts, projects.all)} of{' '}
        {projects.all < prompts ? 'the messages with a known folder' : 'your messages'}.
        {left.length > 0 && (
          <>
            {' '}
            {left.length === 1 ? 'One' : count(left.length)} started well and then heard nothing for
            60 days or more:{' '}
            {shownLeft.map((project, i) => (
              <Fragment key={project.name}>
                {i > 0 && ', '}
                {name(project.name)}
              </Fragment>
            ))}
            .
          </>
        )}
      </p>
    ),
    note: agents.some(({ agent }) => agent === 'codex')
      ? 'Codex does not write the folder in its history, so it counts only in saved chats.'
      : undefined,
  }
}

function mannersScene({ year: { said, length }, we }: Story): Scene {
  const { nice, swear, checked } = said

  return {
    id: 'manners',
    shape: 'share',
    look: LOOKS.rose,
    extra: { shares: [nice / checked, swear / checked] },
    title: {
      before: 'You said please or thanks in',
      big: bigPercent(nice, checked),
      after: 'of your messages.',
    },
    body: (
      <p>
        <i class="key pop" />
        {plural(nice, 'message')} had manners.{' '}
        {swear > 0 ? (
          <>
            <i class="key" />
            {plural(swear, 'message')} had swear words.{' '}
            {swear > nice ? `${we} will remember that.` : `${we} counted those too.`}
          </>
        ) : (
          'None had swear words.'
        )}
      </p>
    ),
    note: dotNote(checked, length),
  }
}

function correctionsScene({ year, we, us }: Story): Scene {
  const { said, flattery, length } = year
  const { corrections, goAheads, checked } = said

  return {
    id: 'no',
    shape: 'share',
    look: LOOKS.paper,
    extra: { shares: [corrections / checked, goAheads / checked] },
    title: { before: `You told ${us} no`, big: count(corrections), after: 'times.' },
    body: (
      <p>
        <i class="key pop" />
        These messages start with a word like “no”, “wait” or “actually”.{' '}
        {goAheads > 0 && (
          <>
            <i class="key" />
            {plural(goAheads, 'message')} said only “yes”, “continue” or the like.{' '}
          </>
        )}
        {flattery &&
          `${we} told you that you were right ${plural(flattery.count, 'time')}, and that is only in the chats still saved since ${localDay(year, flattery.since)}.`}
      </p>
    ),
    note: dotNote(checked, length),
  }
}

/**
 * People take pictures of these screens, so a message stands on one only
 * when it is a common short word.
 */
const COMMON_WORDS =
  /^(?:yes|yep|yeah|no|nope|ok|okay|sure|go|go ahead|go on|do it|yes please|continue|proceed|keep going|sounds good|lgtm|try again|again|retry|next|stop|wait|undo|why|thanks|thank you|please|push|commit|ship it|fix it|hi|hello|hey)$/

function repeatsScene({ year: { said }, we, areNamesShown }: Story): Scene | undefined {
  const [most, ...others] = said.repeated
  if (!most || most.count < ENOUGH.repeats) return

  const isCommon = COMMON_WORDS.test(most.text)
  const runnersUp = others.slice(0, 3).filter(({ text }) => COMMON_WORDS.test(text))

  return {
    id: 'again',
    hidden: isCommon ? undefined : 'the message',
    shape: 'word',
    look: LOOKS.blush,
    extra: { word: isCommon ? most.text : `${count(most.count)}×` },
    title: {
      before: isCommon ? `You typed “${most.text}”` : 'You typed the same message',
      big: count(most.count),
      after: 'times.',
    },
    body: (
      <p>
        {!isCommon && (
          <>
            It was “<Private text={most.text} isShown={areNamesShown} />
            ”.{' '}
          </>
        )}
        {runnersUp.length > 0 && (
          <>
            Then came{' '}
            {runnersUp.map(({ text, count: times }, i) => (
              <Fragment key={text}>
                {separator(i, runnersUp.length, ' and ')}“{text}” ({count(times)})
              </Fragment>
            ))}
            .{' '}
          </>
        )}
        {we} never got tired of it.
      </p>
    ),
  }
}

function priceScene({ year, us }: Story, price: NonNullable<Year['price']>): Scene {
  const { usd, tokens, cached, priced, since } = price
  const missing = priced < tokens ? ' Some tokens have no price.' : ''

  return {
    id: 'price',
    shape: 'pile',
    look: LOOKS.sky,
    title: {
      big: `$${count(Math.round(usd))}${priced < tokens ? '+' : ''}`,
      after: 'at API prices.',
    },
    body: (
      <p>
        That is what {large(tokens)} tokens would cost without a plan. {bigPercent(cached, tokens)}{' '}
        were {us} reading the same thing again.
      </p>
    ),
    note: `An estimate, not your bill. It counts the chats that are still saved, and their subagents, from ${localDay(year, since)}.${missing}`,
  }
}

const labelScene = ({ year: { label } }: Story, share: ComponentChildren): Scene => ({
  id: 'label',
  shape: 'ring',
  look: lookOf(label.type),
  title: { before: 'So this year,', big: `${labelInSentence(label.type, 'you')}.` },
  body: (
    <>
      <p>Why: {label.rule}. It is a joke. The numbers are not.</p>
      {share}
    </>
  ),
})
