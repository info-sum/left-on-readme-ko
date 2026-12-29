import { CHUNK_SIZE, readChunks } from './file-chunks.ts'

/**
 * Something from a log. Any field can be missing or have another type,
 * so readers check what they use.
 */
// biome-ignore lint/suspicious/noExplicitAny: a log has no fixed form.
export type Json = Record<string, any>

/**
 * Most of a log is tool output, images, and copies of instructions that no
 * reader uses. A skim looks at the raw
 * bytes of a long line and returns the few fields that its reader needs, or
 * NOTHING. When it is not certain it
 * returns undefined, and the line is parsed in full.
 *
 * It gets the start of the line, with one character for each byte, and the
 * whole line when that is already in
 * memory. An answer from the start alone means that the rest is never stored.
 *
 * One fact makes this safe: inside a JSON string a quote always has a
 * backslash before it. So bytes such as
 * ,"origin": or {"type": are real keys and never quoted text.
 */
export type Skim = (head: string, bytes?: Buffer) => Json | undefined

export const NOTHING: Json = {}

/** Shorter lines are cheap to parse, so they never depend on a skim. */
const LONG_LINE = 1000
const HEAD_LENGTH = 600
const NEWLINE = 10

const headOf = (bytes: Buffer) => bytes.toString('latin1', 0, HEAD_LENGTH)

/** Makes an object of the first fields in a head. `start` ends with the comma after them. */
export function closed(start: string): Json | undefined {
  try {
    return JSON.parse(`${Buffer.from(start.slice(0, -1), 'latin1')}}`)
  } catch {}
}

/** Yields each JSON record with its line number. A damaged line yields `undefined`. */
export async function* readRecords(
  file: string,
  skim?: Skim,
): AsyncGenerator<{ line: number; record?: Json }> {
  const current = new Line(skim)
  let line = 0

  for await (const chunk of readChunks(file)) {
    let start = 0

    while (start < chunk.length) {
      const newline = chunk.indexOf(NEWLINE, start)
      const isComplete = newline !== -1
      const end = isComplete ? newline : chunk.length

      current.add(chunk.subarray(start, end), isComplete)
      start = end + 1

      if (!isComplete) continue

      line++

      const record = current.finish()
      if (record !== NOTHING) yield { line, record }
    }
  }

  // The last line has no newline when the agent is still writing, or when it was cut.
  const record = current.isEmpty ? NOTHING : current.finish()
  if (record !== NOTHING) yield { line: line + 1, record }
}

class Line {
  private readonly skim?: Skim
  private bytes: Buffer = Buffer.alloc(0)

  /** Holds a line that continues in the next chunk. It grows only for lines that need it. */
  private store: Buffer = Buffer.alloc(0)
  private stored = 0

  /** Set when the head of the line was enough. Then the rest passes by and is not stored. */
  private skimmed: Json | undefined
  private isWhole = false

  constructor(skim?: Skim) {
    this.skim = skim
  }

  get isEmpty() {
    return !this.stored && !this.skimmed
  }

  add(bytes: Buffer, isComplete: boolean) {
    this.bytes = bytes

    if (!this.skimmed && (this.stored || !isComplete)) {
      this.keep(bytes)
      if (!isComplete && this.stored > LONG_LINE) this.skimmed = this.skim?.(headOf(this.bytes))
    }

    if (this.skimmed) this.isWhole = endsWhole(this.bytes) ?? this.isWhole
  }

  /** The record of the complete line. After this, the next line can start. */
  finish(): Json | undefined {
    const record = this.skimmed ? this.skimmedRecord() : parse(this.bytes, this.skim)

    this.stored = 0
    this.skimmed = undefined

    return record
  }

  private skimmedRecord() {
    return this.isWhole ? this.skimmed : undefined
  }

  private keep(bytes: Buffer) {
    const size = this.stored + bytes.length

    if (size > this.store.length) {
      const larger = Buffer.allocUnsafeSlow(Math.max(CHUNK_SIZE, 2 * size))
      this.store.copy(larger, 0, 0, this.stored)
      this.store = larger
    }

    this.stored += bytes.copy(this.store, this.stored)
    this.bytes = this.store.subarray(0, this.stored)
  }
}

function parse(bytes: Buffer, skim?: Skim): Json | undefined {
  const skimmed = bytes.length > LONG_LINE ? skim?.(headOf(bytes), bytes) : undefined
  if (skimmed && endsWhole(bytes)) return skimmed

  const text = bytes.toString()
  if (!text.trim()) return NOTHING

  try {
    const parsed = JSON.parse(text)
    if (parsed && typeof parsed === 'object') return parsed
  } catch {}
}

/**
 * A cheap check for the lines that we do not parse. When an app stops in the
 * middle of a line, the line ends early,
 * or the next record follows it directly: only then can {"key": come after
 * something other than : , or [.
 * We look for that record in the last 4 KB. Other damage inside a skimmed line stays unnoticed.
 * It is undefined when there are only spaces.
 */
function endsWhole(bytes: Buffer): boolean | undefined {
  const end = bytes.toString('latin1', Math.max(0, bytes.length - 4096)).trimEnd()
  if (end) return end.endsWith('}') && !/\{"(?<=[^\s:,[]..)\w+":/s.test(end)
}
