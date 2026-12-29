import { sum } from '../../src/shared/collections.ts'

/**
 * A minimal MP4 file: one silent H.264 track, with the index before the
 * pictures, so a site can play it at once.
 */

export type Movie = {
  width: number
  height: number
  fps: number
  description: Uint8Array
  frames: { size: number; isKey: boolean }[]
}

type Bytes = number[] | Uint8Array

const uint16 = (value: number) => [(value >> 8) & 255, value & 255]
const uint32 = (value: number) => [...uint16(value >>> 16), ...uint16(value)]
const zeros = (count: number): number[] => Array(count).fill(0)
const letters = (text: string) => [...text].map((letter) => letter.charCodeAt(0))

function box(name: string, ...content: Bytes[]): number[] {
  const body = content.flatMap((bytes) => [...bytes])
  return [...uint32(body.length + 8), ...letters(name), ...body]
}

const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(uint32)
const TICKS_PER_FRAME = 512
const ENGLISH = [0x55, 0xc4]
const DPI_72 = uint32(0x480000)

export function mp4Head(movie: Movie): Uint8Array<ArrayBuffer> {
  const type = box('ftyp', letters('isom'), uint32(512), letters('isomiso2avc1mp41'))
  const firstPicture = type.length + index(movie, 0).length + 8
  const size = sum(movie.frames.map((frame) => frame.size))

  return new Uint8Array([
    ...type,
    ...index(movie, firstPicture),
    ...uint32(size + 8),
    ...letters('mdat'),
  ])
}

function index(movie: Movie, firstPicture: number): number[] {
  const { width, height, fps, frames } = movie
  const ticksPerSecond = uint32(fps * TICKS_PER_FRAME)
  const length = uint32(frames.length * TICKS_PER_FRAME)
  const size = [...uint32(width * 65536), ...uint32(height * 65536)]

  const header = box(
    'mvhd',
    zeros(12),
    ticksPerSecond,
    length,
    uint32(0x10000),
    [1, 0],
    zeros(10),
    MATRIX,
    zeros(24),
    uint32(2),
  )

  const trackHeader = box(
    'tkhd',
    uint32(3),
    zeros(8),
    uint32(1),
    zeros(4),
    length,
    zeros(16),
    MATRIX,
    size,
  )

  const media = box(
    'mdia',
    box('mdhd', zeros(12), ticksPerSecond, length, ENGLISH, zeros(2)),
    box('hdlr', zeros(8), letters('vide'), zeros(12), letters('Video\0')),
    box(
      'minf',
      box('vmhd', uint32(1), zeros(8)),
      box('dinf', box('dref', zeros(4), uint32(1), box('url ', uint32(1)))),
      pictureTable(movie, firstPicture),
    ),
  )

  return box('moov', header, box('trak', trackHeader, media))
}

function pictureTable(movie: Movie, firstPicture: number): number[] {
  const { frames } = movie
  const count = uint32(frames.length)
  const one = uint32(1)
  const keys = frames.flatMap(({ isKey }, i) => (isKey ? [i + 1] : []))

  return box(
    'stbl',
    box('stsd', zeros(4), one, pictureFormat(movie)),
    box('stts', zeros(4), one, count, uint32(TICKS_PER_FRAME)),
    box('stss', zeros(4), uint32(keys.length), keys.flatMap(uint32)),
    box('stsc', zeros(4), one, one, count, one),
    box(
      'stsz',
      zeros(8),
      count,
      frames.flatMap(({ size }) => uint32(size)),
    ),
    box('stco', zeros(4), one, uint32(firstPicture)),
  )
}

const pictureFormat = ({ width, height, description }: Movie) =>
  box(
    'avc1',
    zeros(6),
    uint16(1),
    zeros(16),
    uint16(width),
    uint16(height),
    DPI_72,
    DPI_72,
    zeros(4),
    uint16(1),
    zeros(32),
    uint16(24),
    [255, 255],
    box('avcC', description),
  )
