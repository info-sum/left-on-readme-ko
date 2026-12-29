import type { Year } from '../reports/year.ts'
import { AGENTS, list } from './agents.ts'

/** Why a year can start before the oldest chat. It is undefined when no agent keeps such a list. */
export function sourceOf({ agents, partial }: Year): string | undefined {
  const listed = agents.filter(({ agent }) => !partial.includes(agent))
  if (!listed.length) return

  const names = list(listed.map(({ agent }) => AGENTS[agent].name))
  const verb = listed.length > 1 ? 'keep' : 'keeps'

  return `This can go back further than the chats, because ${names} ${verb} a separate list of what you typed.`
}
