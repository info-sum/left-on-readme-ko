import { loadFonts } from '../drawing/canvas.ts'
import { fileName } from './files.ts'
import { mp4Head } from './mp4.ts'
import { STORY } from './poster.ts'
import type { Reel } from './reel.ts'

const FPS = 30
const FRAME_MICROSECONDS = 1e6 / FPS
const KEY_FRAME_EVERY = FPS * 2

/** More pictures than this in the queue only cost memory. */
const LONGEST_QUEUE = 8
const LONGEST_WORK = 10

const CONFIG: VideoEncoderConfig = {
  codec: 'avc1.42E028',
  ...STORY,
  bitrate: 8_000_000,
  framerate: FPS,
}

export const canFilm = () => typeof VideoEncoder !== 'undefined'

export async function film(
  reel: Reel,
  signal: AbortSignal,
  onProgress: (part: number) => void,
): Promise<File> {
  await loadFonts()

  const { supported } = await VideoEncoder.isConfigSupported(CONFIG)
  if (!supported) throw new Error('No H.264')

  const canvas = document.createElement('canvas')
  Object.assign(canvas, STORY)

  const ctx = canvas.getContext('2d')!
  const moments = momentsOf(reel)
  const recorder = new Recorder(signal)

  try {
    let workStart = performance.now()

    for (const [i, { index, time }] of moments.entries()) {
      reel.drawShot(ctx, index, time)
      recorder.add(canvas, i)

      if (performance.now() - workStart > LONGEST_WORK || recorder.isBusy) {
        await recorder.rest()
        onProgress(i / moments.length)
        workStart = performance.now()
      }

      recorder.check()
    }

    return await recorder.finish(moments.length, fileName(reel.name, 'mp4'))
  } finally {
    recorder.close()
  }
}

const momentsOf = ({ shots }: Reel) =>
  shots.flatMap(({ seconds }, index) =>
    Array.from({ length: Math.round(seconds * FPS) }, (_, i) => ({ index, time: i / FPS })),
  )

class Recorder {
  private readonly signal: AbortSignal
  private readonly encoder: VideoEncoder
  private readonly chunks: EncodedVideoChunk[] = []
  private description?: Uint8Array
  private error?: unknown

  constructor(signal: AbortSignal) {
    this.signal = signal

    this.encoder = new VideoEncoder({
      output: (chunk, metadata) => {
        this.chunks.push(chunk)
        const description = metadata?.decoderConfig?.description
        if (description) this.description = bytesOf(description)
      },
      error: (error) => {
        this.error = error
      },
    })

    this.encoder.configure(CONFIG)
  }

  get isBusy() {
    return this.encoder.encodeQueueSize > LONGEST_QUEUE
  }

  add(canvas: HTMLCanvasElement, index: number) {
    const frame = new VideoFrame(canvas, {
      timestamp: Math.round(index * FRAME_MICROSECONDS),
      duration: Math.round(FRAME_MICROSECONDS),
    })

    this.encoder.encode(frame, { keyFrame: index % KEY_FRAME_EVERY === 0 })
    frame.close()
  }

  /** Waits at least one moment, and until the queue is short again. */
  async rest() {
    do {
      await breathe()
    } while (this.isBusy && !this.error && !this.signal.aborted)
  }

  check() {
    if (this.error) throw this.error
    this.signal.throwIfAborted()
  }

  async finish(frames: number, name: string): Promise<File> {
    await this.encoder.flush()

    if (this.error) throw this.error
    if (!this.description || this.chunks.length !== frames) throw new Error('No video')

    const head = mp4Head({
      ...STORY,
      fps: FPS,
      description: this.description,
      frames: this.chunks.map(({ byteLength, type }) => ({
        size: byteLength,
        isKey: type === 'key',
      })),
    })

    const pictures = this.chunks.map((chunk) => {
      const bytes = new Uint8Array(chunk.byteLength)
      chunk.copyTo(bytes)
      return bytes
    })

    return new File([head, ...pictures], name, { type: 'video/mp4' })
  }

  close() {
    if (this.encoder.state !== 'closed') this.encoder.close()
  }
}

const bytesOf = (data: AllowSharedBufferSource) =>
  ArrayBuffer.isView(data)
    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    : new Uint8Array(data)

const breathe = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel()

    port1.onmessage = () => {
      port1.close()
      resolve()
    }

    port2.postMessage(0)
  })
