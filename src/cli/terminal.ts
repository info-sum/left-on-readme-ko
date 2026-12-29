import { execFile } from 'node:child_process'
import { createInterface } from 'node:readline/promises'

export function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

export async function confirm(question: string, isAgreed: boolean): Promise<boolean> {
  if (isAgreed) return true
  if (!process.stdin.isTTY) return fail('\nAdd --yes to continue without a question.')

  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await terminal.question(`\n${question} (y/N) `)

  terminal.close()

  return /^y(es)?$/i.test(answer.trim())
}

/**
 * One line that counts the files. It is only for a person, so a program that
 * reads the output does not see it.
 */
export const progressLine = {
  show(done: number, total: number) {
    if (process.stderr.isTTY) process.stderr.write(`\r${done} of ${total} files`)
  },
  clear() {
    if (process.stderr.isTTY) process.stderr.write('\r\x1b[K')
  },
}

export const indented = (lines: string[]) =>
  lines.map((line) => (line ? `  ${line}` : '')).join('\n')

const BROWSER_COMMANDS: Partial<Record<NodeJS.Platform, [string, ...string[]]>> = {
  darwin: ['open'],
  win32: ['rundll32', 'url.dll,FileProtocolHandler'],
}

export function openBrowser(url: string) {
  const [program, ...args] = BROWSER_COMMANDS[process.platform] ?? ['xdg-open']

  // The address is on the screen, so a computer without a browser is not a problem.
  execFile(program, [...args, url], () => {})
}
