import { useMemo, useRef, useState } from 'preact/hooks'
import type { Review } from '../../../src/reports/review.ts'
import { AGENTS } from '../../../src/shared/agents.ts'
import { present, sum } from '../../../src/shared/collections.ts'
import { count, moment, plural } from '../../../src/shared/format.ts'
import { More } from '../../ui/blocks.tsx'
import { Dialogue, type OpenChat } from './open-chat.tsx'

const PAGE = 5
const FILTERS = ['All', 'Questions', 'Stops'] as const

type Filter = (typeof FILTERS)[number]

export function countOpenChats(reviews: Review[]): Record<Filter, number> {
  const questions = sum(reviews.map((review) => review.unanswered.length))
  const stops = sum(reviews.map((review) => review.walkedOut.length))
  return { All: questions + stops, Questions: questions, Stops: stops }
}

export function findOpenChats(reviews: Review[], filter: Filter = 'All', search = ''): OpenChat[] {
  const words = search.trim().toLowerCase()

  const matches = ({ agent, project, said, isStopped }: OpenChat) => {
    if (filter !== 'All' && isStopped !== (filter === 'Stops')) return false
    return [AGENTS[agent].name, project, said].some((text) => text.toLowerCase().includes(words))
  }

  return reviews
    .flatMap(({ unanswered, walkedOut }) => [
      ...unanswered.map((chat) => ({ ...chat, isStopped: false })),
      ...walkedOut.map((chat) => ({ ...chat, isStopped: true })),
    ])
    .filter(matches)
    .sort((a, b) => b.saidAt - a.saidAt)
}

/**
 * All chats that wait for you. With `only`, it is a part of another answer
 * and has no title and no filter.
 */
export function Inbox({ reviews, only }: { reviews: Review[]; only?: Filter }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>(only ?? 'All')
  const [limit, setLimit] = useState(PAGE)
  const list = useRef<HTMLElement>(null)
  const counts = countOpenChats(reviews)
  const chats = useMemo(() => findOpenChats(reviews, filter, search), [reviews, filter, search])

  const showMore = () => {
    setLimit(limit + PAGE)

    // The keyboard goes to the first new row, because the button moves away and can disappear.
    requestAnimationFrame(() =>
      list.current?.querySelectorAll('summary')[limit]?.focus({ preventScroll: true }),
    )
  }

  const titleOf = ({ agent, saidAt, isStopped }: OpenChat) =>
    present([
      isStopped ? 'Stopped' : 'Question',
      reviews.length > 1 && AGENTS[agent].name,
      moment(saidAt),
    ]).join(' · ')

  return (
    <section class="inbox" ref={list}>
      {!only && <h2>Pick up where you left off</h2>}
      <p>These chats show no follow-up for at least 24 hours. Open a row to see the message.</p>
      {!only && counts.Questions > 0 && counts.Stops > 0 && (
        <div class="buttons">
          {FILTERS.map((name) => (
            <button
              key={name}
              class={filter === name ? '' : 'quiet'}
              aria-pressed={filter === name}
              onClick={() => {
                setFilter(name)
                setLimit(PAGE)
              }}
            >
              {name} {count(counts[name])}
            </button>
          ))}
        </div>
      )}
      {counts[only ?? 'All'] > 1 && (
        <label class="field">
          Search chats
          <input
            type="search"
            autoComplete="off"
            spellcheck={false}
            placeholder="Agent, project or excerpt"
            value={search}
            onInput={(event) => {
              setSearch(event.currentTarget.value)
              setLimit(PAGE)
            }}
          />
        </label>
      )}
      <p role="status" class={chats.length ? 'unseen' : ''}>
        {chats.length
          ? search && `${plural(chats.length, 'chat')} found.`
          : 'No matching chats. Try another word or filter.'}
      </p>
      {chats.slice(0, limit).map((chat) => (
        <More
          key={`${chat.agent}:${chat.saidAt}:${chat.open}:${chat.isStopped}`}
          label={titleOf(chat)}
        >
          <Dialogue chat={chat} />
        </More>
      ))}
      {chats.length > limit && (
        <div class="buttons">
          <button onClick={showMore}>Show more ({count(chats.length - limit)} left)</button>
        </div>
      )}
    </section>
  )
}
