import { firstTime } from '../shared/collections.ts'
import { humanMessages, isReadable } from '../shared/sessions.ts'
import type { Agent, Session } from '../shared/types.ts'

/** With fewer messages than this, nothing is a habit yet. */
export const MIN_MESSAGES = 20
const MAX_MESSAGES = 400
const MAX_CHARS = 60_000
const MIN_WORDS = 3
const MAX_LENGTH = 500

export type Said = { at: number; text: string }
export type Rule = { rule: string; quotes: Said[] }

export type HouseRules = {
  agent: Agent

  /** The number of messages that the agent read. */
  read: number
  rules: Rule[]

  /** The number of rules without two real quotes. */
  dropped: number
}

export function messagesFor(sessions: Session[], agent: Agent): Said[] {
  const isNew = firstTime()

  const messages = sessions
    .filter((session) => session.agent === agent && isReadable(session))
    .flatMap(humanMessages)
    .map(({ at, text }) => ({ at, text: text.trim() }))
    .filter(isUseful)
    .sort((a, b) => b.at - a.at)
    .filter(({ at, text }) => isNew(`${at}|${text}`))
    .slice(0, MAX_MESSAGES)

  let size = 0

  const firstTooMany = messages.findIndex(({ text }) => {
    size += text.length
    return size > MAX_CHARS
  })

  return firstTooMany === -1 ? messages : messages.slice(0, firstTooMany)
}

const isUseful = ({ text }: Said) =>
  text.length <= MAX_LENGTH && !text.startsWith('/') && text.split(/\s+/).length >= MIN_WORDS
