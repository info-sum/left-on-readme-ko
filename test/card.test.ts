import { afterEach, expect, test, vi } from 'vitest'
import { type CardFacts, cardFacts, yearFacts } from '../src/reports/facts.ts'
import { yearOf } from '../src/reports/year.ts'
import { encode } from '../src/shared/friend-code.ts'
import { TYPE_NAMES } from '../src/shared/labels.ts'
import { loadingLines } from '../src/shared/loading-lines.ts'
import { reportUrl } from '../web/chat/report-link.ts'
import { REVIEW } from '../web/demo/review.ts'
import { demoYear } from '../web/demo/year.ts'
import type { Ctx } from '../web/drawing/canvas.ts'
import { cardAlt, drawCard } from '../web/share/card.ts'
import { recapReel } from '../web/share/recap-reel.ts'
import type { Post } from '../web/share/reel.ts'
import { drawStory } from '../web/share/story.ts'
import { scenesOf } from '../web/share/story-scenes.ts'
import { drawVersus } from '../web/share/versus-card.ts'
import { yearReel } from '../web/year/year-reel.ts'

const SECRET = 'SECRET'
const captionOf = ({ words, link }: Post) => `${words}\n${link}`

/** The same moment, with every text that a card must not show. */
const hide = <Moment extends object>(moment: Moment) => ({
  ...moment,
  said: SECRET,
  reply: SECRET,
  project: SECRET,
  open: SECRET,
})

const PRIVATE_REVIEW = {
  ...REVIEW,
  silence: hide(REVIEW.silence!),
  unanswered: REVIEW.unanswered.map(hide),
  walkedOut: REVIEW.walkedOut.map(hide),
  fights: {
    ...REVIEW.fights,
    tools: [{ name: SECRET, count: 9 }],
    worst: { project: SECRET, count: 9, open: SECRET },
  },
  style: { ...REVIEW.style, repeated: [{ text: SECRET, count: 9 }] },
  setup: { ...REVIEW.setup!, notSeen: [SECRET] },
}

const PRIVATE_FACTS = cardFacts(PRIVATE_REVIEW)

/** The facts of somebody with one short chat. */
const factsOfOneChat = (type: CardFacts['type']): CardFacts => ({
  agent: 'codex',
  conversations: 1,
  type,
  fights: 0,
  forgot: 0,
  leftOnRead: 0,
})

/** Moments of a scene: the start, on the way, and at rest. */
const TIMES = [0, 0.5, 9]
const BROKEN = /SECRET|undefined|NaN/
const BROKEN_OR_ZERO = /SECRET|undefined|NaN|\b0 (fights|questions|times)/
const ABOUT_YOU = /\byou\b|\byour\b|You're/i

globalThis.Path2D ??= class {} as unknown as typeof Path2D

afterEach(() => {
  vi.unstubAllGlobals()
})

function textOf(draw: (ctx: Ctx) => void): string {
  const texts: string[] = []
  const settings: Record<string, unknown> = {}

  const canvas = new Proxy(settings, {
    get(target, name: string) {
      if (name === 'measureText') return (text: string) => ({ width: text.length * 20 })
      if (name === 'fillText') return (text: string) => texts.push(text)

      return name === 'canvas' ? undefined : (target[name] ?? (() => {}))
    },
  })

  draw(canvas as unknown as Ctx)

  return texts.join(' ')
}

const textOfCard = (facts: CardFacts) => textOf((ctx) => drawCard(ctx, facts))

const textOfScene = (facts: CardFacts, index: number, time: number) =>
  textOf((ctx) => drawStory(ctx, facts, index, time))

test('no card, link, or description contains private text', () => {
  const texts = [
    JSON.stringify(PRIVATE_FACTS),
    cardAlt(PRIVATE_FACTS),
    ...loadingLines(PRIVATE_FACTS),
  ]

  expect(texts.join()).not.toContain(SECRET)
  expect(textOfCard(PRIVATE_FACTS)).not.toMatch(BROKEN)
  expect(encode(PRIVATE_FACTS)).toMatch(/^[a-z0-9-]+$/)
})

test.each(TYPE_NAMES)('the card of "%s" works with almost no data', (type) => {
  const text = textOfCard(factsOfOneChat(type))
  expect(text).toContain('npx info-sum/left-on-readme-ko')
  expect(text).not.toMatch(BROKEN_OR_ZERO)
})

test.each(TYPE_NAMES)('every scene of the story of "%s" works, and has no private text', (type) => {
  for (const facts of [{ ...PRIVATE_FACTS, type }, factsOfOneChat(type)]) {
    const last = scenesOf(facts).length - 1

    for (let index = 0; index <= last; index++) {
      for (const time of TIMES) {
        expect(textOfScene(facts, index, time)).not.toMatch(BROKEN_OR_ZERO)
      }
    }

    expect(textOfScene(facts, last, 9)).toContain('npx info-sum/left-on-readme-ko')
  }
})

test.each(TYPE_NAMES)(
  'the card and the video of "%s" speak for the person who shares them',
  (type) => {
    vi.stubGlobal('SITE', 'https://example.com/')

    const facts = { ...cardFacts(REVIEW), type }

    const texts = [
      textOfCard(facts),
      textOf((ctx) => drawVersus(ctx, facts, facts)),
      cardAlt(facts),
      captionOf(recapReel(facts)),
      ...scenesOf(facts).flatMap((scene, index) => [...scene.say, textOfScene(facts, index, 9)]),
    ]

    for (const text of texts) {
      const withoutQuestion = text.replace(/How do you treat your (coding )?agent\?/, '')
      expect(withoutQuestion).not.toMatch(ABOUT_YOU)
      expect(withoutQuestion).not.toContain('I start to answer')
    }
  },
)

test.each(TYPE_NAMES)('the caption of "%s" fits in a post and has no private text', (type) => {
  vi.stubGlobal('SITE', 'https://example.com/')

  const text = captionOf(recapReel({ ...PRIVATE_FACTS, type }))
  expect(text).toContain('npx info-sum/left-on-readme-ko')
  expect(text).not.toMatch(BROKEN)
  expect(text.length).toBeLessThan(280)
})

test.each(['christmas', 'new-year'])('cards and stories work on a holiday: %s', (day) => {
  vi.stubGlobal('HOLIDAY', day)
  expect(textOfCard(PRIVATE_FACTS)).not.toMatch(BROKEN)
  for (const time of TIMES) expect(textOfScene(PRIVATE_FACTS, 0, time)).not.toMatch(BROKEN)
})

/** The year of somebody with one message. */
const yearOfOneMessage = () => {
  const at = new Date(2026, 5, 1, 9).getTime()
  const prompt = { at, agent: 'codex', text: SECRET, project: `/x/${SECRET}` } as const
  return yearOf([prompt], [], new Date(2026, 11, 30).getTime())!
}

/** Only the dotted year needs real pixels. Here each pixel belongs to a digit. */
function stubPixels() {
  const pixels = {
    font: '',
    fillText() {},
    measureText: () => ({ width: 200, actualBoundingBoxAscent: 70, actualBoundingBoxDescent: 0 }),
    getImageData: (_x: number, _y: number, width: number, height: number) => ({
      data: new Uint8Array(width * height * 4).fill(255),
    }),
  }

  vi.stubGlobal('document', {
    fonts: { check: () => true },
    createElement: () => ({ getContext: () => pixels }),
  })
}

test('the year card and video work for a full year and for one message, and speak as the person', () => {
  vi.stubGlobal('SITE', 'https://example.com/')
  stubPixels()

  const fullYear = yearFacts(demoYear())

  const years = [
    fullYear,
    yearFacts(yearOfOneMessage()),
    ...TYPE_NAMES.map((type) => ({ ...fullYear, type })),
  ]

  for (const facts of years) {
    const reel = yearReel(facts)

    const texts = [
      textOf(reel.drawCard),
      captionOf(reel),
      ...reel.shots.flatMap(({ say }, index) => [
        ...say,
        ...TIMES.map((time) => textOf((ctx) => reel.drawShot(ctx, index, time))),
      ]),
    ]

    for (const text of texts) {
      expect(text).not.toMatch(/SECRET|undefined|NaN|\b1 (days|messages|times)\b/)
      expect(text.replace(/How was (your 2026|yours)\?/i, '')).not.toMatch(ABOUT_YOU)
    }

    expect(captionOf(reel).length).toBeLessThan(280)
  }
})

test('a report contains only the section, version, and apps', () => {
  const url = new URL(reportUrl('https://github.com/a/b', '0.1.0', 'Fights', ['Codex']))
  expect(url.pathname).toBe('/a/b/issues/new')
  expect(url.searchParams.get('body')).toContain('Section: Fights\nVersion: 0.1.0\nApps: Codex')
})
