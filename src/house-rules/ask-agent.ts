import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Agent } from '../shared/types.ts'
import type { HouseRules, Said } from './messages.ts'
import { ANSWER_SCHEMA, checkAnswer, promptFor } from './prompt.ts'
import { runCommand } from './run-command.ts'

type AskAgent = (prompt: string, folder: string) => Promise<unknown>

/**
 * Each one runs the person's own agent once, without commands or files and no
 * saved session, in an empty folder.
 */
export const ASK_AGENT: Partial<Record<Agent, AskAgent>> = {
  claude: askClaude,
  codex: askCodex,
}

export async function findHouseRules(agent: Agent, messages: Said[]): Promise<HouseRules> {
  const ask = ASK_AGENT[agent]
  if (!ask) throw new Error('This agent cannot suggest rules.')

  const folder = await mkdtemp(join(tmpdir(), 'left-on-readme-'))

  try {
    const answer = await ask(promptFor(messages), folder)
    return { agent, read: messages.length, ...checkAnswer(answer, messages) }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

async function askClaude(prompt: string, folder: string): Promise<unknown> {
  const args = [
    '-p',
    '--safe-mode',
    ...['--tools', ''],
    '--strict-mcp-config',
    '--no-session-persistence',
    ...['--output-format', 'json'],
    ...['--json-schema', JSON.stringify(ANSWER_SCHEMA)],
  ]

  const answer = JSON.parse(await runCommand('claude', args, { folder, input: prompt }))
  if (answer.is_error) throw new Error(String(answer.result).slice(0, 400))

  return answer.structured_output
}

async function askCodex(prompt: string, folder: string): Promise<unknown> {
  await writeFile(join(folder, 'schema.json'), JSON.stringify(ANSWER_SCHEMA))

  const features = enabledFeatures(await runCommand('codex', ['features', 'list'], { folder }))
  if (!features.includes('shell_tool')) {
    throw new Error('We could not switch off the tools in this version of Codex.')
  }

  const args = [
    'exec',
    '--json',
    '--ephemeral',
    '--skip-git-repo-check',
    '--ignore-user-config',
    '--ignore-rules',
    ...features.flatMap((name) => ['--disable', name]),
    ...['-c', 'web_search="disabled"'],
    ...['-s', 'read-only'],
    ...['--output-schema', 'schema.json'],
    ...['-o', 'answer.json'],
    '-',
  ]

  await runCommand('codex', args, { folder, input: prompt, isAllowed: isOnlyTalk })

  return JSON.parse(await readFile(join(folder, 'answer.json'), 'utf8'))
}

/** Codex has no single switch for its tools, so we turn off every feature that is on. */
export const enabledFeatures = (list: string): string[] =>
  list
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter((words) => words.length > 2 && words.at(-1) === 'true')
    .map((words) => words[0]!)

/** False when a line from `codex exec --json` shows anything except text. */
export function isOnlyTalk(line: string): boolean {
  if (!line.trim()) return true

  try {
    const { item } = JSON.parse(line)
    return !item || ['agent_message', 'reasoning', 'error'].includes(item.type)
  } catch {
    return false
  }
}
