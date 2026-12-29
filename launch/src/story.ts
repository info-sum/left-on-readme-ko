import type { BillFacts, CardFacts } from '../../src/reports/facts.ts'
import { AGENTS } from '../../src/shared/agents.ts'
import { clock, date, duration, plural } from '../../src/shared/format.ts'
import data from './facts.json'
import type { Mood } from './look.ts'

type Facts = {
  chat: CardFacts & { yourReply: number; agentReply: number }
  bill: BillFacts
  idleServers: number
  stopped: number
  refused: number
  again: { text: string; count: number }
  question: { project: string; saidAt: number; said: string }
}

/** The numbers of the example chat. `facts.mjs` takes them from the demo of the app. */
export const facts = data as unknown as Facts
const { chat, bill, idleServers, stopped, refused, again, question } = facts
const { name, resume } = AGENTS[chat.agent]

export const COMMAND = 'npx left-on-readme'

type Scene = { id: string; seconds: number; mood: Mood }

export const SCENES = [
  { id: 'turn', seconds: 3.6, mood: 'sun' },
  { id: 'terminal', seconds: 2.9, mood: 'dusk' },
  { id: 'talk', seconds: 2.7, mood: 'Low drama' },
  { id: 'wait', seconds: 4.4, mood: 'Dry texter' },
  { id: 'stops', seconds: 3.7, mood: 'Control freak' },
  { id: 'read', seconds: 5.2, mood: 'Low drama' },
  { id: 'again', seconds: 3.6, mood: 'Broken record' },
  { id: 'bill', seconds: 5.6, mood: 'Mixed signals' },
  { id: 'crew', seconds: 3.8, mood: 'Night owl' },
  { id: 'labels', seconds: 3.1, mood: 'Hot-headed' },
  { id: 'private', seconds: 3, mood: 'Just met' },
  { id: 'end', seconds: 4.6, mood: 'sun' },
] as const satisfies Scene[]

export type SceneId = (typeof SCENES)[number]['id']

/**
 * The short version, for the gallery of Product Hunt. It repeats for
 * ever, so it starts with the title.
 */
export const LOOP: SceneId[] = ['turn', 'wait', 'bill', 'crew']

const dayAndMonth = (at: number) => date(at).replace(/ \d+$/, '')

export const WORDS = {
  agent: name,
  turn: ['How do you', 'treat your', 'coding agents?'],
  terminal: 'Reading your chats on this computer.',
  talk: 'We need to talk.',
  wait: {
    agent: `I start to answer in ${duration(chat.agentReply)}.`,
    you: `You take ${duration(chat.yourReply)}.`,
    agentPart: chat.agentReply / chat.yourReply,
  },
  stops: `You stopped me ${plural(stopped, 'time')}.`,
  refused: `And you refused ${plural(refused, 'action')}. I'm fine.`,
  read: `You left ${plural(chat.leftOnRead, 'question')} on read.`,
  question: {
    from: `${question.project}, ${dayAndMonth(question.saidAt)}, ${clock(question.saidAt)}`,
    said: question.said,
    open: `${resume}7c1e4b52`,
    note: 'To answer me now:',
  },
  again: `You typed “${again.text}” ${plural(again.count, 'time')}.`,
  bill: {
    title: ['And here is', 'the bill.'],
    paper: 'The bill',
    note: 'at API prices',
    idle: `${plural(idleServers, 'MCP server')} did nothing.`,
  },
  crew: [`${bill.atOnce} agents worked for you`, 'at the same time.'],
  crewNote: `Out of ${plural(bill.subagents, 'subagent')}. Did you say thank you?`,
  labels: ['Every agent gives you a label.', 'Every label has a rule.'],
  private: ['Nothing leaves', 'your computer.', 'No account and no tracking.'],
  end: 'Free and open source. For Claude Code, Codex, and four more agents.',
}
