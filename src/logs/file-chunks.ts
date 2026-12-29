import { closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { createZstdDecompress, zstdDecompressSync } from 'node:zlib'

export const CHUNK_SIZE = 1 << 18

/** A stream costs more memory than the text of a small file. */
const SMALL_FILE = 1 << 20

/** The bytes of a file, also of a packed one. Each chunk is valid only until the next one. */
export async function* readChunks(file: string): AsyncGenerator<Buffer> {
  if (!file.endsWith('.zst')) {
    yield* rawChunks(file)
    return
  }

  const text = statSync(file).size < SMALL_FILE && unpack(readFileSync(file))

  if (text) yield text
  else yield* unpackedChunks(file)
}

const spareBuffers: Buffer[] = []

/** Reads into one buffer that is used again. New buffers for 2 GB of logs cost much memory. */
function* rawChunks(file: string): Generator<Buffer> {
  const descriptor = openSync(file, 'r')
  const buffer = spareBuffers.pop() ?? Buffer.allocUnsafeSlow(CHUNK_SIZE)

  try {
    while (true) {
      const size = readSync(descriptor, buffer, 0, CHUNK_SIZE, null)
      if (!size) return

      yield buffer.subarray(0, size)
    }
  } finally {
    closeSync(descriptor)
    spareBuffers.push(buffer)
  }
}

/**
 * Codex can still be writing the file. Node.js 24 calls that an error, and
 * older versions return what is there.
 */
const isUnfinished = (error: unknown) => (error as NodeJS.ErrnoException).code === 'Z_BUF_ERROR'

function unpack(packed: Buffer): Buffer | undefined {
  try {
    return zstdDecompressSync(packed)
  } catch (error) {
    if (!isUnfinished(error)) throw error
  }
}

async function* unpackedChunks(file: string): AsyncGenerator<Buffer> {
  const unpacked = createZstdDecompress({ chunkSize: CHUNK_SIZE / 2 })

  const feed = async () => {
    for (const chunk of rawChunks(file)) {
      await new Promise((done) => unpacked.write(chunk, done))
    }

    unpacked.end()
  }

  feed().catch((error) => unpacked.destroy(error))

  try {
    yield* unpacked
  } catch (error) {
    if (!isUnfinished(error)) throw error
  }
}
