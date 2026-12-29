import { readdir, stat } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { parentPort, Worker } from 'node:worker_threads'
import { AGENT_IDS, type Agent } from '../shared/agents.ts'
import { sum } from '../shared/collections.ts'
import type { Session } from '../shared/types.ts'
import { readClaude } from './claude.ts'
import { readCodex } from './codex.ts'
import { readCopilot } from './copilot.ts'
import type { Roots } from './folders.ts'
import { type PromptLogs, readGemini } from './gemini.ts'
import { readGrok } from './grok.ts'
import { readOpencode } from './opencode.ts'

type Source = {
  folders: string[]
  isSession: (name: string) => boolean

  /** One file can hold many sessions. */
  read: (file: string, promptLogs: PromptLogs) => Promise<Session | Session[]>

  /** True when the files are directly in the folder. */
  isFlat?: boolean
}

const SOURCES: Record<Agent, Source> = {
  claude: {
    folders: ['projects'],
    isSession: (name) => name.endsWith('.jsonl'),
    read: readClaude,
  },
  codex: {
    folders: ['sessions', 'archived_sessions'],
    isSession: (name) => /^rollout-.*\.jsonl(\.zst)?$/.test(name),
    read: readCodex,
  },
  opencode: {
    folders: ['.'],
    isSession: (name) => /^opencode(-[\w-]+)?\.db$/.test(name),
    read: readOpencode,
    isFlat: true,
  },
  gemini: {
    folders: ['tmp'],
    isSession: (name) => /^session-.*\.jsonl?$/.test(name),
    read: readGemini,
  },
  copilot: {
    folders: ['session-state'],
    isSession: (name) => name === 'events.jsonl',
    read: readCopilot,
  },
  grok: {
    folders: ['sessions'],
    isSession: (name) => name === 'updates.jsonl',
    read: readGrok,
  },
}

export type Failure = { file: string; reason: string }
export type Loaded = { sessions: Session[]; failed: Failure[] }

type Job = { agent: Agent; file: string; index: number }
type Result = { index: number; sessions: Session[]; error?: string }

/**
 * Readers leave much garbage and keep little. Without a limit V8 collects it
 * late, and each worker grows by 100 MB.
 */
const WORKER_MEMORY = { maxYoungGenerationSizeMb: 4, maxOldGenerationSizeMb: 1024 }

/**
 * More than 5 workers save almost no time, because the largest file often decides it, and each one
 * costs memory.
 */
const MAX_WORKERS = 5

/** Starting a worker takes longer than reading a few small files. */
const MIN_BYTES_FOR_WORKER = 32 << 20

type Options = {
  onProgress?: (done: number, total: number) => void

  /**
   * The program that a worker runs. It must call `answerJobs`. Without it,
   * this thread reads everything.
   */
  workerUrl?: URL
  workerMemory?: typeof WORKER_MEMORY
}

/** Reads every saved chat of every agent. A log that cannot be read goes to `failed`. */
export async function loadSessions(roots: Roots, options: Options = {}): Promise<Loaded> {
  const { jobs, failed } = await findLogs(roots)
  const results: Result[] = []
  let done = 0

  const onResult = (result: Result) => {
    shareFileNames(result.sessions)
    results[result.index] = result
    done++
    options.onProgress?.(done, jobs.length)
  }

  // Large files start first, but the results keep the order of the files, for copies and ties.
  const sizes = options.workerUrl && jobs.length > 1 ? await Promise.all(jobs.map(sizeOf)) : []

  const workerCount = Math.min(
    MAX_WORKERS,
    availableParallelism(),
    jobs.length,
    Math.floor(sum(sizes) / MIN_BYTES_FOR_WORKER),
  )

  let remaining = jobs

  if (options.workerUrl && workerCount > 1) {
    const queue = jobs.toSorted((a, b) => sizes[b.index]! - sizes[a.index]!)

    remaining = await readInWorkers(queue, onResult, {
      count: workerCount,
      url: options.workerUrl,
      memory: options.workerMemory ?? WORKER_MEMORY,
    })
  }

  const readJob = createReader()
  for (const job of remaining) onResult(await readJob(job))

  for (const { index, error } of results) {
    if (error !== undefined) failed.push({ file: jobs[index]!.file, reason: error })
  }

  return { sessions: results.flatMap((result) => result.sessions), failed }
}

/** The other end of a worker: reads one log for each message, until a message is empty. */
export function answerJobs() {
  const readJob = createReader()
  parentPort!.on('message', async (job: Job | null) => {
    if (job) parentPort!.postMessage(await readJob(job))
    else parentPort!.close()
  })
}

function createReader() {
  const promptLogs: PromptLogs = new Map()

  return async ({ agent, file, index }: Job): Promise<Result> => {
    try {
      const sessions = [await SOURCES[agent].read(file, promptLogs)].flat()
      return { index, sessions }
    } catch (error) {
      return { index, sessions: [], error: (error as Error).message }
    }
  }
}

async function findLogs(roots: Roots) {
  const jobs: Job[] = []
  const failed: Failure[] = []

  for (const agent of AGENT_IDS) {
    const source = SOURCES[agent]

    for (const name of source.folders) {
      const folder = join(roots[agent], name)

      try {
        for (const file of await findFiles(folder, source)) {
          jobs.push({ agent, file, index: jobs.length })
        }
      } catch (error) {
        failed.push({ file: folder, reason: (error as Error).message })
      }
    }
  }

  return { jobs, failed }
}

async function findFiles(folder: string, { isSession, isFlat }: Source): Promise<string[]> {
  try {
    const entries = await readdir(folder, { recursive: !isFlat, withFileTypes: true })
    return entries
      .filter((entry) => entry.isFile() && isSession(entry.name))
      .map((entry) => join(entry.parentPath, entry.name))
      .sort()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

const sizeOf = ({ file }: Job) =>
  stat(file).then(
    ({ size }) => size,
    () => 0,
  )

/** A message from a worker holds a new copy of the file name for each event. This keeps one. */
function shareFileNames(sessions: Session[]) {
  for (const { events } of sessions) {
    const file = events[0]?.ref.file
    for (const { ref } of events) if (ref.file === file) ref.file = file
  }
}

/**
 * Returns the logs that are too big for a worker. The main thread has more
 * memory, so it can read them after this.
 */
async function readInWorkers(
  queue: Job[],
  onResult: (result: Result) => void,
  { count, url, memory }: { count: number; url: URL; memory: typeof WORKER_MEMORY },
): Promise<Job[]> {
  const tooBig: Job[] = []
  let next = 0

  const runWorker = (onDone: () => void) => {
    const worker = new Worker(url, { resourceLimits: memory })
    let job: Job | undefined

    const sendNext = () => {
      job = queue[next++]
      worker.postMessage(job ?? null)
    }

    worker.on('message', (result: Result) => {
      onResult(result)
      sendNext()
    })

    worker.on('error', () => {
      if (job) tooBig.push(job)
    })

    // One log that is too big must not stop the others, so a new worker takes over.
    worker.on('exit', () => (job ? runWorker(onDone) : onDone()))
    sendNext()
  }

  await Promise.all(Array.from({ length: count }, () => new Promise<void>(runWorker)))

  return tooBig
}
