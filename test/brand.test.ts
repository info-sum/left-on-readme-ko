import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { HEIGHT, PATH, WIDTH } from '../web/drawing/logo-path.ts'
import { holidayOn } from '../web/ui/holiday.ts'

const read = (file: string) => readFileSync(file, 'utf8')

test('the logo is large in the middle and small at both ends', () => {
  let x = 0
  let y = 0

  const points = [...PATH.matchAll(/([Ml])(-?\d+)[ ]?(-?\d+)/g)].map(([, kind, a, b]) => {
    ;[x, y] = kind === 'M' ? [+a!, +b!] : [x + +a!, y + +b!]
    return [x, y] as const
  })

  const tall = (from: number, to: number) => {
    const ys = points.filter(([x]) => x >= from * WIDTH && x <= to * WIDTH).map(([, y]) => y)
    return (Math.max(...ys) - Math.min(...ys)) / HEIGHT
  }

  expect(tall(0.45, 0.6)).toBeGreaterThan(0.85)
  expect(tall(0, 0.03)).toBeLessThan(tall(0.45, 0.6) * 0.8)

  // A bracket is taller than a letter.
  expect(tall(0.97, 1)).toBeLessThan(tall(0.45, 0.6))
})

test('the app has only our own fonts', () => {
  const urls = [...read('web/ui/fonts.css').matchAll(/url\('(.*?)'\)/g)].map((m) => m[1])
  expect(urls).toEqual(['../../fonts/readme-squish.woff2'])
  expect(read('package.json')).not.toMatch(/fontsource/)
  expect(read('LICENSE')).toMatch(/^MIT License/)
})

test('a holiday is one whole day in Los Angeles, every year', () => {
  for (let year = 2026; year < 2076; year++) {
    // Both days are in winter, so Los Angeles is 8 hours behind UTC.
    for (const [day, first, name] of [
      [25, Date.UTC(year, 11, 25, 8), 'christmas'],
      [1, Date.UTC(year, 0, 1, 8), 'new-year'],
    ] as const) {
      expect(holidayOn(new Date(first - 1)), `${day} ${year}`).toBeUndefined()
      expect(holidayOn(new Date(first))).toBe(name)
      expect(holidayOn(new Date(first + 86_400_000 - 1))).toBe(name)
      expect(holidayOn(new Date(first + 86_400_000))).toBeUndefined()
    }
  }

  expect(holidayOn(new Date(Date.UTC(2026, 11, 29, 20)))).toBeUndefined()
})

test('the drawings do not use the names of real products', () => {
  const files = [
    'web/share/card.ts',
    'web/share/versus-card.ts',
    'web/share/story.ts',
    'web/share/story-scenes.ts',
    'web/chat/message.tsx',
    'web/drawing/buddy.ts',
  ]

  expect(files.map(read).join('\n')).not.toMatch(
    /whats ?app|instagram|tik ?tok|telegram|imessage|rockstar|grand theft|\bgta\b|pixar|inside out|vice city|wasted/i,
  )
})
