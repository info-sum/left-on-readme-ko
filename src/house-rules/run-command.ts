import { type ChildProcess, spawn } from 'node:child_process'

const TIMEOUT_MS = 5 * 60 * 1000
const MAX_ERROR = 400
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const

type Options = {
  folder: string
  input?: string

  /** Checks each line of output. The first line that is not allowed stops the command. */
  isAllowed?: (line: string) => boolean
}

export function runCommand(
  command: string,
  args: string[],
  { folder, input = '', isAllowed }: Options,
): Promise<string> {
  return new Promise((resolve, reject) => {
    // The command can be a script that starts the real program. A group
    // of its own lets us stop both.
    const child = spawn(command, args, { cwd: folder, stdio: 'pipe', detached: true })
    const release = stopWithThisProgram(child)

    const timeout = setTimeout(() => {
      stopGroup(child)
      reject(new Error(`${command} took too long, so we stopped it.`))
    }, TIMEOUT_MS)

    let output = ''
    let errors = ''
    let checked = 0

    const hasForbiddenLine = () => {
      if (!isAllowed) return false

      const end = output.lastIndexOf('\n') + 1
      const lines = output.slice(checked, end).split('\n')

      checked = end

      return !lines.every(isAllowed)
    }

    child.stdout.setEncoding('utf8').on('data', (text: string) => {
      output += text

      if (!hasForbiddenLine()) return

      stopGroup(child)
      reject(new Error('The agent tried to use a tool, so we stopped it.'))
    })

    child.stderr.setEncoding('utf8').on('data', (text: string) => {
      errors += text
    })

    child.on('error', (error) => {
      clearTimeout(timeout)
      release()
      reject(error)
    })

    child.on('close', (code) => {
      clearTimeout(timeout)
      release()

      if (code === 0) return resolve(output)

      const reason = (errors.trim() || output.trim()).slice(-MAX_ERROR)
      reject(new Error(reason || `${command} stopped with code ${code}`))
    })

    // The command can end before it has read everything. Its exit code says what went wrong.
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
}

function stopGroup(child: ChildProcess) {
  if (!child.pid) return

  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {
    // It has already ended.
  }
}

/**
 * Ctrl+C does not reach the group, so we stop it when this program ends.
 * Returns a function that undoes this.
 */
function stopWithThisProgram(child: ChildProcess) {
  const stop = () => stopGroup(child)
  const quit = () => process.exit(130)

  process.once('exit', stop)

  for (const signal of SIGNALS) process.once(signal, quit)

  return () => {
    process.off('exit', stop)
    for (const signal of SIGNALS) process.off(signal, quit)
  }
}
