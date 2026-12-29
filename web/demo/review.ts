import { type AgentActivity, activityOf } from '../../src/metrics/activity.ts'
import { billsOf } from '../../src/metrics/bill.ts'
import { WORDS } from '../../src/metrics/style.ts'
import type { Report, Review } from '../../src/reports/review.ts'
import { chooseStatus } from '../../src/shared/labels.ts'
import { demoCrew } from './crew.ts'
import { at, minutes, seconds } from './dates.ts'
import { demoSessions } from './sessions.ts'

const DAY = minutes(24 * 60)

export const REVIEW: Review = {
  agent: 'claude',
  canSuggestRules: true,
  conversations: 64,
  since: at('2026-11-21T09:12'),
  until: at('2026-12-20T23:48'),
  you: { count: 559, median: minutes(9.6) },
  agentTimes: { count: 582, median: seconds(6.4) },
  silence: {
    agent: 'claude',
    project: 'side-project-7',
    open: '',
    saidAt: at('2026-11-28T01:52'),
    said: 'All 212 tests pass. Your app is ready to launch. Shall I deploy it?',
    repliedAt: at('2026-11-28T01:52') + 9.3 * DAY,
    reply: 'wait what were we building',
  },
  unanswered: [
    {
      agent: 'claude',
      project: 'todo-app-final-v3',
      open: '',
      saidAt: at('2026-12-06T22:10'),
      said: 'I found two ways to fix the login page. Do you want the quick one or the correct one?',
    },
    {
      agent: 'claude',
      project: 'portfolio',
      open: '',
      saidAt: at('2026-12-14T00:31'),
      said: 'The button is now 2 pixels to the left. Is this what you meant by “more premium”?',
    },
  ],
  style: {
    messages: 640,
    hours: [
      31, 22, 9, 2, 0, 0, 1, 4, 14, 33, 41, 38, 19, 24, 36, 40, 35, 27, 18, 25, 41, 58, 69, 53,
    ],
    repeated: [
      { text: 'continue', count: 47 },
      { text: 'still broken', count: 19 },
      { text: 'why', count: 12 },
      { text: 'make it pop', count: 6 },
    ],
    counts: { nice: 58, swear: 5, confused: 4 },
    words: WORDS,
  },
  setup: {
    since: at('2026-11-21T09:12'),
    installed: 23,
    recent: 1,
    instructions: 18_400,
    notSeen: [
      '10x-engineer',
      'clean-code',
      'daily-standup',
      'design-critic',
      'haiku-commits',
      'inbox-zero',
      'landing-page',
      'logo-maker',
      'meeting-notes',
      'pitch-deck',
      'seo-wizard',
      'startup-ideas',
      'tweet-writer',
      'ui-polish',
      'weekly-review',
    ],
  },
  fights: {
    stopped: 14,
    refused: 8,
    plans: 3,
    tools: [
      { name: 'run a command', count: 5 },
      { name: 'change a file', count: 3 },
    ],
    worst: { project: 'landing-page-v9', count: 6, open: '' },
  },
  forgot: { total: 17, asked: 2, most: 5 },
  walkedOut: [
    {
      agent: 'claude',
      project: 'snake-game',
      open: '',
      saidAt: at('2026-12-11T02:14'),
      said: 'make the snake feel more like a founder',
    },
  ],
  status: chooseStatus({
    messages: 640,
    replies: 559,
    medianReplyMs: minutes(9.6),
    conversations: 64,
    finished: 60,
    nice: 58,
    swears: 5,
    confused: 4,
    late: 64,
    leftOnRead: 2,
    fights: 22,
    topRepeat: 47,
    words: 14,
  }),
}

export function demoReport(): Report {
  const now = at('2026-12-20T23:59')
  const activity = activityOf(demoSessions(), now)

  return {
    bill: billsOf([...demoSessions(), ...demoCrew()], now),
    activity,
    reviews: activity.agents.map((agent) =>
      agent.agent === 'claude' ? { ...REVIEW, style: styleOf(agent) } : codexReview(agent),
    ),
    retention: { claude: 30 },
    coverage: { files: 128, failed: 0, badLines: 0, skipped: 0, automatic: 27, folders: [] },
  }
}

/** The review and the activity must show the same number of messages. */
const styleOf = ({ hours, count }: AgentActivity) => ({
  ...REVIEW.style,
  hours: hours.map((hour) => hour.count),
  messages: count,
})

/** Codex is easier to live with, so the comparison has something to say. */
function codexReview(activity: AgentActivity): Review {
  const { agent, chats, count: messages, night } = activity
  const you = { count: 201, median: minutes(1.5) }
  const fights = { stopped: 8, refused: 0, plans: 0, tools: [] }
  const counts = { nice: 4, swear: 0, confused: 0 }

  return {
    ...REVIEW,
    agent,
    conversations: chats,
    you,
    agentTimes: { count: 240, median: seconds(18) },
    silence: undefined,
    unanswered: [],
    walkedOut: [],
    style: { ...styleOf(activity), repeated: [], counts },
    setup: {
      since: REVIEW.since!,
      installed: 8,
      recent: 0,
      notSeen: ['release-notes', 'accessibility', 'translate'],
    },
    fights,
    forgot: { total: 3, asked: 0, most: 1 },
    status: chooseStatus({
      messages,
      replies: you.count,
      medianReplyMs: you.median,
      conversations: chats,
      finished: 37,
      nice: counts.nice,
      swears: counts.swear,
      confused: counts.confused,
      late: night.count,
      leftOnRead: 0,
      fights: fights.stopped,
      topRepeat: 0,
      words: 6,
    }),
  }
}
