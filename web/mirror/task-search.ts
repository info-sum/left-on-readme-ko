import { mirror } from './data.ts'

const COMMON_WORDS = new Set(
  'please this that will should need want make with from have your when what into then also could would like just about there some code check using help'.split(
    ' ',
  ),
)

const termsOf = (text: string) => {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []
  return new Set(words.filter((word) => !COMMON_WORDS.has(word)))
}

export const PAST_TASKS = mirror.followups.map((followup) => ({
  ...followup,
  terms: termsOf(followup.task),
}))

export type PastTask = (typeof PAST_TASKS)[number]

export function searchTasks(query: string): PastTask[] {
  const wanted = query.trim().toLowerCase()
  return PAST_TASKS.filter(({ task }) => task.toLowerCase().includes(wanted)).slice(0, 6)
}

export function similarTasks(draft: string): PastTask[] {
  const terms = [...termsInDraft(draft)]
  const sharedWith = (past: PastTask) => terms.filter((term) => past.terms.has(term)).length

  return PAST_TASKS.map((past) => ({ past, shared: sharedWith(past) }))
    .filter(({ past, shared }) => shared > 0 && !draft.includes(past.reply))
    .sort((a, b) => b.shared - a.shared)
    .slice(0, 2)
    .map(({ past }) => past)
}

export const termsInDraft = (draft: string) => termsOf(draft.split('\n')[0]!)
