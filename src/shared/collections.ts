export type Count = { name: string; count: number }

export const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

/** Leaves out what does not exist, so a list can have parts like `isLate && 'late'`. */
export const present = <Item>(items: (Item | false | undefined | null | '' | 0)[]): Item[] =>
  items.filter((item) => !!item) as Item[]

export function increment<Key>(counts: Map<Key, number>, key: Key, by = 1) {
  counts.set(key, (counts.get(key) ?? 0) + by)
}

/** The highest count first. Equal counts are in alphabetical order. */
export const ranked = (counts: Map<string, number>): Count[] =>
  [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1))

export function tally(names: string[]): Count[] {
  const counts = new Map<string, number>()
  for (const name of names) increment(counts, name)
  return ranked(counts)
}

/** The middle value, or the mean of the two middle values. It is 0 for an empty list. */
export function median(values: number[]): number {
  if (!values.length) return 0

  const sorted = values.toSorted((a, b) => a - b)
  const middle = sorted.length / 2

  return (sorted[Math.floor(middle)]! + sorted[Math.ceil(middle) - 1]!) / 2
}

/** Says for each key if this is the first time that it sees it. */
export function firstTime() {
  const seen = new Set<string>()
  return (key: string) => !seen.has(key) && !!seen.add(key)
}
