import { join } from 'node:path'
import { firstTime } from '../shared/collections.ts'
import { humanMessages, isReadable, messageKey } from '../shared/sessions.ts'
import type { Agent, HumanEvent, Session } from '../shared/types.ts'
import type { Roots } from './folders.ts'
import type { Failure } from './load.ts'
import { optionalString } from './log-reader.ts'
import { type Json, readRecords } from './records.ts'

/** One message that a person typed. */
export type Prompt = {
  at: number
  agent: Agent
  text: string

  /** Missing in the oldest lines of a history. */
  chat?: string
  project?: string

  /** True when only a saved session has it. */
  saved?: boolean
}

type HistoryLine = { at: unknown; text: unknown; chat: unknown; project?: unknown }

/**
 * Two agents also keep a list of everything you typed in the terminal. They
 * delete old sessions, but not this list,
 * so it is the only record of a whole year.
 */
const HISTORY: Partial<Record<Agent, (record: Json) => HistoryLine>> = {
  claude: (r) => ({ at: r.timestamp, text: r.display, chat: r.sessionId, project: r.project }),
  codex: (r) => ({ at: r.ts * 1000, text: r.text, chat: r.session_id }),
}

export const HISTORY_AGENTS = Object.keys(HISTORY) as Agent[]

/** The history and the session save the same message a moment apart. */
const SAME_MOMENT = 5000

/**
 * Every message to an agent that this computer still knows, oldest first. A list
 * that cannot be read goes to `failed`.
 */
export async function promptsOf(
  roots: Roots,
  sessions: Session[],
  failed: Failure[] = [],
): Promise<Prompt[]> {
  const histories = HISTORY_AGENTS.map((agent) =>
    readHistory(agent, join(roots[agent], 'history.jsonl'), failed),
  )

  const history = (await Promise.all(histories)).flat()

  // Codex does not write the folder in its history. A saved session has it.
  const folders = new Map<string, string>()

  for (const { agent, id, project } of sessions) {
    if (optionalString(project)) folders.set(`${agent}|${id}`, project!)
  }

  for (const prompt of history) {
    prompt.project ??= folders.get(`${prompt.agent}|${prompt.chat}`)
  }

  return [...history, ...onlyInSessions(history, sessions)]
    .filter((prompt) => prompt.text.trim() && !isCommand(prompt.text))
    .sort((a, b) => a.at - b.at)
}

async function readHistory(agent: Agent, file: string, failed: Failure[]): Promise<Prompt[]> {
  const prompts: Prompt[] = []

  try {
    for await (const { record } of readRecords(file)) {
      if (!record) continue

      const { at, text, chat, project } = HISTORY[agent]!(record)
      if (typeof at !== 'number' || !(at > 0) || typeof text !== 'string') continue

      prompts.push({
        at,
        agent,
        text,
        chat: optionalString(chat),
        project: optionalString(project),
      })
    }
  } catch (error) {
    // Codex can be set to keep no history, and a new install has none.
    const { code, message } = error as NodeJS.ErrnoException
    if (code !== 'ENOENT') failed.push({ file, reason: message })
  }

  return prompts
}

/**
 * The app shows a long paste or a picture as a mark in square brackets.
 * The person did not type the mark.
 */
export const withoutMarks = (text: string) =>
  text.replace(/\[(?:Pasted text|Image|\.\.\.Truncated text) #\d+[^\]]*\]/g, ' ').trim()

/**
 * `/compact` and `!ls` are for the app and the terminal, not for the agent. A dropped file starts
 * with a slash too, but it has more of them.
 */
export const isCommand = (text: string) => text.startsWith('!') || /^\/[\w:.-]+(?:\s|$)/.test(text)

const startOfText = (text: string) => withoutMarks(text).slice(0, 30)
const isSameMoment = (a: { at: number }, b: { at: number }) => Math.abs(a.at - b.at) <= SAME_MOMENT

/** The desktop apps do not write to the history, so only a saved session has their messages. */
function onlyInSessions(history: Prompt[], sessions: Session[]): Prompt[] {
  const byChat = Map.groupBy(history, (p) => `${p.agent}|${p.chat}`)
  const byText = Map.groupBy(history, (p) => `${p.agent}|${startOfText(p.text)}`)

  // A forked chat repeats the messages of the first one.
  const isNew = firstTime()

  /** A fork has a new name, and the history has its copied messages under the old one. */
  const isInOtherChat = (agent: Agent, message: HumanEvent) =>
    byText
      .get(`${agent}|${startOfText(message.text)}`)
      ?.some((prompt) => isSameMoment(prompt, message))

  return sessions.filter(isReadable).flatMap((session) => {
    const { agent, id: chat } = session
    const unmatched = [...(byChat.get(`${agent}|${chat}`) ?? [])]

    return humanMessages(session)
      .filter((message) => {
        if (!isNew(messageKey(agent, message))) return false
        return !removeMatch(unmatched, message) && !isInOtherChat(agent, message)
      })
      .map(({ at, text }) => {
        const project = optionalString(session.project)
        return { at, agent, text, chat, project, saved: true }
      })
  })
}

/**
 * Takes the prompt for this message out of the list. The same text is a
 * better match than the same time.
 */
function removeMatch(prompts: Prompt[], message: HumanEvent): boolean {
  const text = startOfText(message.text)
  let match = prompts.findIndex((prompt) => startOfText(prompt.text) === text)

  if (match < 0) match = prompts.findIndex((prompt) => isSameMoment(prompt, message))

  if (match < 0) return false

  prompts.splice(match, 1)

  return true
}
