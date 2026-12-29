/** Prints every number of the app, in UTC, for check/recount.py. */
import { defaultRoots } from '../src/logs/folders.ts'
import { loadSessions } from '../src/logs/load.ts'
import { measureFights } from '../src/metrics/fights.ts'
import { measureReplies } from '../src/metrics/replies.ts'
import { measureStyle } from '../src/metrics/style.ts'
import { reportOf } from '../src/reports/review.ts'
import { AGENT_IDS, type Agent } from '../src/shared/agents.ts'

type Ref = { file: string; line: number }
type Review = Awaited<ReturnType<typeof reportOf>>['reviews'][number]

process.env.TZ = 'UTC'

const now = Number(process.argv[2])

const roots = defaultRoots()
const { sessions, failed } = await loadSessions(roots)
const replies = measureReplies(sessions, now)
const { fights, forgot, walkedOut } = measureFights(sessions, now)
const style = measureStyle(sessions, 'UTC')
const report = await reportOf({ sessions, failed }, roots, now)

const entry = (ref: Ref, value = 0) => [`${ref.file}:${ref.line}`, value]
const timeEntry = ({ ref, ms }: { ref: Ref; ms: number }) => entry(ref, ms)
const wordEntry = (ref: Ref) => entry(ref)

const fightsOf = (kind: (typeof fights)[number]['kind']) =>
  fights.filter((fight) => fight.kind === kind).map(({ ref }) => entry(ref))

function skillsOf(agent: Agent): string[] {
  const own = sessions.filter((session) => session.agent === agent)
  return [...new Set(own.flatMap((session) => [...session.skillsUsed]))].sort()
}

const summaryOf = (review: Review) => ({
  conversations: review.conversations,
  messages: review.style.messages,
  hours: review.style.hours,
  counts: review.style.counts,
  repeated: review.style.repeated.map(({ count }) => count),
  you: review.you.median ?? null,
  agent: review.agentTimes.median ?? null,
  silence: review.silence ? review.silence.repliedAt! - review.silence.saidAt : null,
  stopped: review.fights.stopped,
  refused: review.fights.refused,
  plans: review.fights.plans,
  worst: review.fights.worst?.count ?? null,
  forgot: review.forgot.total,
  most: review.forgot.most,
  questions: review.unanswered.length,
  walked: review.walkedOut.length,
  label: review.status.type,
})

const output = {
  yours: replies.yours.map(timeEntry),
  agents: replies.agents.map(timeEntry),
  runs: replies.runs.map(timeEntry),
  leftOnRead: replies.leftOnRead.map(({ ref }) => entry(ref)),
  stopped: fightsOf('stopped'),
  refused: fightsOf('refused'),
  plan: fightsOf('plan'),
  forgot: forgot.map(({ ref, manual }) => entry(ref, Number(manual))),
  walkedOut: walkedOut.map(({ ref }) => entry(ref)),
  lengths: style.lengths.sort((a, b) => a - b),
  messages: style.messages,
  hours: style.hours,
  nice: style.words.nice.map(wordEntry),
  swear: style.words.swear.map(wordEntry),
  confused: style.words.confused.map(wordEntry),
  repeated: style.repeated.map(({ text, count }) => [text, count]),
  skills: Object.fromEntries(AGENT_IDS.map((agent) => [agent, skillsOf(agent)])),
  reviews: Object.fromEntries(report.reviews.map((review) => [review.agent, summaryOf(review)])),
  activity: report.activity,
  setup: Object.fromEntries(report.reviews.map(({ agent, setup }) => [agent, setup ?? null])),
  files: {
    sessions: sessions.length,
    failed: failed.length,
    unreadable: sessions.filter((session) => session.unreadable).length,
  },
}

console.log(JSON.stringify(output))
