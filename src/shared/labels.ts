/** What the label is based on. All counts are for one agent. */
export type Habits = {
  messages: number
  replies: number
  medianReplyMs?: number
  conversations: number
  finished: number
  nice: number
  swears: number
  confused: number
  late: number
  leftOnRead: number
  fights: number
  topRepeat: number
  words?: number
}

/** Fewer than this is an accident, not a habit. */
const MIN_TIMES = 3
const MIN_MESSAGES = 20
const MIN_REPLIES = 5

type Label = {
  habit: string
  times: (habits: Habits) => number

  /**
   * The habit divided by its limit, so 1 or more reaches it. One division of whole
   * numbers keeps equal results equal.
   */
  share: (habits: Habits) => number
}

/**
 * The label is the habit that is furthest over its limit.
 * The limits come from real people in the SWE-chat logs: at most about one person
 * in five reaches a limit, so a label
 * says something. Those logs have no time zones, so the limit for the night is our own choice.
 */
const LABELS = {
  'Sweet talker': {
    habit: 'please or thanks in at least 6% of messages',
    times: (h) => h.nice,
    share: (h) => (h.nice * 100) / (h.messages * 6),
  },
  'Hot-headed': {
    habit: 'swear words in at least 1% of messages',
    times: (h) => h.swears,
    share: (h) => (h.swears * 100) / h.messages,
  },
  'Mixed signals': {
    habit: "“I don't understand”, or similar, in at least 1% of messages",
    times: (h) => h.confused,
    share: (h) => (h.confused * 100) / h.messages,
  },
  'Night owl': {
    habit: 'at least 15% of messages between midnight and 05:00',
    times: (h) => h.late,
    share: (h) => (h.late * 100) / (h.messages * 15),
  },
  'Broken record': {
    habit: 'the same short message in at least 6% of messages',
    times: (h) => h.topRepeat,
    share: (h) => (h.topRepeat * 100) / (h.messages * 6),
  },
  Ghost: {
    habit: 'at least 10% of finished conversations left on a question',
    times: (h) => h.leftOnRead,
    share: (h) => (h.leftOnRead * 10) / h.finished,
  },
  'Control freak': {
    habit: 'at least 3 stops or refusals for every 2 conversations',
    times: (h) => h.fights,
    share: (h) => (h.fights * 2) / (h.conversations * 3),
  },
  'Dry texter': {
    habit: 'half of your messages have 8 words or fewer',
    times: () => MIN_TIMES,
    share: (h) => (h.words ? 8 / h.words : 0),
  },
  Oversharer: {
    habit: 'half of your messages have 20 words or more',
    times: () => MIN_TIMES,
    share: (h) => (h.words ?? 0) / 20,
  },
} satisfies Record<string, Label>

type EarnedType = keyof typeof LABELS

const EARNED_TYPES = Object.keys(LABELS) as EarnedType[]

export type Type = EarnedType | 'Low drama' | 'Just met'

export const TYPE_NAMES: Type[] = [...EARNED_TYPES, 'Low drama', 'Just met']

/** What it takes to get each label, in words. */
export const LIMITS = {
  ...Object.fromEntries(EARNED_TYPES.map((type) => [type, LABELS[type].habit])),
  'Low drama': 'no habit reached its limit',
  'Just met': `fewer than ${MIN_MESSAGES} messages or ${MIN_REPLIES} replies so far`,
} as Record<Type, string>

export type Status = { type: Type; rule: string }

const statusOf = (type: Type): Status => ({ type, rule: LIMITS[type] })

export function chooseStatus(habits: Habits): Status {
  const { messages, replies, medianReplyMs } = habits
  if (messages < MIN_MESSAGES || replies < MIN_REPLIES || medianReplyMs === undefined) {
    return statusOf('Just met')
  }

  const reached = EARNED_TYPES.map((type) => ({ type, share: LABELS[type].share(habits) })).filter(
    ({ type, share }) => share >= 1 && LABELS[type].times(habits) >= MIN_TIMES,
  )
  if (!reached.length) return statusOf('Low drama')

  return statusOf(reached.reduce((best, next) => (next.share > best.share ? next : best)).type)
}

const SPEAKERS = {
  you: { is: "You're", sends: 'You send' },
  me: { is: "I'm", sends: 'I send' },
  friend: { is: 'Your friend is', sends: 'Your friend sends' },
}

function articleFor(type: Type): string {
  if (type === 'Low drama' || type === 'Hot-headed') return ''
  return /^[AEIOU]/.test(type) ? 'an ' : 'a '
}

/**
 * The label in a sentence. The page talks to you. Cards and videos are for other
 * people, so there you talk as "I".
 */
export function labelOf(type: Type, who: keyof typeof SPEAKERS): string {
  if (type === 'Just met') return 'We just met'
  if (type === 'Mixed signals') return `${SPEAKERS[who].sends} mixed signals`

  return `${SPEAKERS[who].is} ${articleFor(type)}${type.toLowerCase()}`
}
