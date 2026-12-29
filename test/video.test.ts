import { expect, test } from 'vitest'
import { mp4Head } from '../web/share/mp4.ts'

test('the index of a video points to its pictures', () => {
  const frames = Array.from({ length: 65 }, (_, i) => ({ size: 100 + i, isKey: i % 60 === 0 }))

  const head = mp4Head({
    width: 1080,
    height: 1920,
    fps: 30,
    description: new Uint8Array([1, 66, 224, 40]),
    frames,
  })

  const text = String.fromCharCode(...head)
  const view = new DataView(head.buffer)
  const after = (name: string, n: number) => view.getUint32(text.indexOf(name) + 4 + n)

  expect(after('stco', 8)).toBe(head.length)

  expect(view.getUint32(text.lastIndexOf('mdat') - 4) - 8).toBe(
    frames.reduce((sum, f) => sum + f.size, 0),
  )

  expect([after('stsz', 8), after('stsz', 12), after('stsz', 16)]).toEqual([65, 100, 101])
  expect([after('stss', 4), after('stss', 8), after('stss', 12)]).toEqual([2, 1, 61])
})
