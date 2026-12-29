import type { Agent, HumanEvent, Session } from './types.ts'

const isHuman = (event: { type: string }): event is HumanEvent => event.type === 'human'

export const humanMessages = (session: Session): HumanEvent[] => session.events.filter(isHuman)

/** A chat with a person, in a log that shows who typed what. */
export const isReadable = (session: Session) => session.kind === 'main' && !session.unreadable

/** A readable chat in which a person typed something. */
export const isTalk = (session: Session) => isReadable(session) && session.events.some(isHuman)

/** Resumed and forked chats copy earlier messages. A copy has the same key as the first one. */
export const messageKey = (agent: Agent, message: { at: number; text: string }) =>
  `${agent}|${message.at}|${message.text.slice(0, 200)}`

/** A forked chat starts with a copy of the first one, so both have the same start. */
export function startOf(session: Session): string | undefined {
  if (session.agent === 'codex') return `codex|${session.forkedFrom ?? session.id}`

  const first = session.events.find(isHuman)
  return first && messageKey(session.agent, first)
}

/** Chats that go on in a fork without a copy of their messages, as "agent|id". */
export const continuedChats = (sessions: Session[]) =>
  new Set(
    sessions
      .filter((s) => s.forkedFrom && s.kind === 'main' && s.events.some(isHuman))
      .map((s) => `${s.agent}|${s.forkedFrom}`),
  )
