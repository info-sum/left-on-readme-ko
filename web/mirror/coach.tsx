import { useState } from 'preact/hooks'
import { present } from '../../src/shared/collections.ts'
import { plural } from '../../src/shared/format.ts'
import type { Children } from '../ui/blocks.tsx'
import { useChoices } from './choices.ts'
import { dateOf, dayOf, type MirrorData, mirror } from './data.ts'
import {
  PAST_TASKS,
  type PastTask,
  searchTasks,
  similarTasks,
  termsInDraft,
} from './task-search.ts'

type Habit = MirrorData['habits'][number]

const FILTERS = { Suggestions: undefined, Saved: 'saved', Dismissed: 'hidden' } as const

type Filter = keyof typeof FILTERS

const FILTER_NAMES = Object.keys(FILTERS) as Filter[]

export function Coach() {
  const [draft, setDraft] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')

  const addToDraft = (text: string) => {
    if (draft.split('\n').includes(text)) return setNotice('Already in your draft.')

    setDraft(present([draft.trim(), text]).join('\n'))
    setNotice('Added to your draft.')
  }

  const editDraft = (text: string) => {
    setDraft(text)
    setNotice('')
  }

  return (
    <main class="coach">
      <DraftEditor draft={draft} notice={notice} onEdit={editDraft} onNotice={setNotice} />
      <section>
        <input
          type="search"
          aria-label="Search previous tasks"
          placeholder="Search previous tasks, e.g. checkout"
          value={query}
          onInput={(event) => setQuery(event.currentTarget.value)}
        />
        {query.trim() && <PastTasks tasks={searchTasks(query)} onAdd={addToDraft} />}
        {/* It stays in the page, so the filter is the same after a search. */}
        <div hidden={!!query.trim()}>
          <Suggestions draft={draft} onAdd={addToDraft} />
        </div>
      </section>
    </main>
  )
}

type DraftEditorProps = {
  draft: string
  notice: string
  onEdit: (text: string) => void
  onNotice: (text: string) => void
}

function DraftEditor({ draft, notice, onEdit, onNotice }: DraftEditorProps) {
  const copy = () =>
    navigator.clipboard.writeText(draft).then(
      () => onNotice('Copied to clipboard.'),
      () => onNotice('Select the draft and copy it manually.'),
    )

  return (
    <section>
      <small>Daily coach　 /　 {dayOf(mirror.now)}</small>
      <h1>
        Ask once,
        <br />
        <i>not twice.</i>
      </h1>
      <p>
        Start typing to find earlier tasks with the same words. Add useful follow-ups to your
        prompt.
      </p>
      <label for="draft">Your next prompt</label>
      <textarea
        id="draft"
        spellcheck={false}
        value={draft}
        placeholder="Describe the task, then add an instruction…"
        onInput={(event) => onEdit(event.currentTarget.value)}
      />
      <div class="actions">
        <button class="primary" disabled={!draft.trim()} onClick={copy}>
          Copy prompt <b>↗</b>
        </button>
        <span role="status">{notice}</span>
      </div>
      <p class="note">
        Review the draft before you paste it. It stays in this tab until you reload or close it.
      </p>
    </section>
  )
}

type OnAdd = { onAdd: (text: string) => void }

function Suggestions({ draft, onAdd }: OnAdd & { draft: string }) {
  const { choices, choose, isTemporary } = useChoices()
  const [filter, setFilter] = useState<Filter>('Suggestions')
  const habits = mirror.habits.filter(({ id }) => choices[id] === FILTERS[filter])
  const hasNothingToMatch = !termsInDraft(draft).size && !habits.length
  const tasks = hasNothingToMatch ? PAST_TASKS.slice(0, 3) : similarTasks(draft)

  return (
    <>
      <div class="filters">
        {FILTER_NAMES.map((name) => (
          <button key={name} aria-pressed={name === filter} onClick={() => setFilter(name)}>
            {name}
          </button>
        ))}
      </div>
      {filter === 'Suggestions' && tasks.length > 0 && <PastTasks tasks={tasks} onAdd={onAdd} />}
      {isTemporary && <p>Storage unavailable. Choices last only in this tab.</p>}
      {!habits.length && (
        <p>
          {filter === 'Suggestions'
            ? 'No more repeated instructions. Search a task to see past follow-ups.'
            : `No ${filter.toLowerCase()} instructions.`}
        </p>
      )}
      {habits.map((habit) => (
        <HabitCard key={habit.id} habit={habit}>
          {filter === 'Dismissed' ? (
            <button onClick={() => choose(habit.id)}>Restore</button>
          ) : (
            <>
              <button onClick={() => onAdd(habit.rule)}>+ Add to prompt</button>
              <button onClick={() => choose(habit.id, filter === 'Saved' ? undefined : 'saved')}>
                {filter === 'Saved' ? 'Unsave' : 'Save'}
              </button>
              <button onClick={() => choose(habit.id, 'hidden')}>Dismiss</button>
            </>
          )}
        </HabitCard>
      ))}
    </>
  )
}

const PastTasks = ({ tasks, onAdd }: OnAdd & { tasks: PastTask[] }) => (
  <>
    <p class="note">
      {tasks.length ? 'Your earlier message and your next reply' : 'No matching tasks'} · searched{' '}
      {plural(PAST_TASKS.length, 'recent exchange')}
    </p>
    {tasks.map(({ agent, at, task, reply }) => (
      <article key={`${at} ${reply}`}>
        <small>
          {agent} · {dateOf(at)}
        </small>
        <p>{task}</p>
        <h3>{reply}</h3>
        <button onClick={() => onAdd(reply)}>+ Add reply</button>
      </article>
    ))}
  </>
)

const HabitCard = ({ habit, children }: Children & { habit: Habit }) => (
  <article>
    <small>
      {habit.suggested ? 'Suggested wording' : 'Your words'} · {habit.count} chats
    </small>
    <h3>{habit.rule}</h3>
    <p>
      {habit.after} after an agent response · {habit.today} today
    </p>
    <details>
      <summary>See examples</summary>
      <p>
        Latest match per chat: {habit.recent} in the last 7 days, {habit.prior} in the previous 7.
      </p>
      {habit.examples.map(({ text, agent, at, after }) => (
        <blockquote key={`${at} ${text}`}>
          {text}
          <sub>
            {agent} · {dateOf(at)}
            {after ? ' · follow-up' : ''}
          </sub>
        </blockquote>
      ))}
    </details>
    <div class="actions">{children}</div>
  </article>
)
