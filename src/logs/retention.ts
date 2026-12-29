import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { AGENTS, type Agent } from '../shared/agents.ts'
import type { Roots } from './folders.ts'
import type { Json } from './records.ts'

/**
 * The number of days after which an agent deletes a chat. Agents without a known limit are missing.
 */
export type Retention = Partial<Record<Agent, number>>

const HOURS = { h: 1, d: 24, w: 24 * 7 }

export async function readRetention(roots: Roots): Promise<Retention> {
  const [claude, gemini] = await Promise.all([
    readSettings(roots.claude),
    readSettings(roots.gemini),
  ])

  return { ...entry('claude', claudeDays(claude)), ...entry('gemini', geminiDays(gemini)) }
}

const entry = (agent: Agent, days?: number): Retention =>
  days === undefined ? {} : { [agent]: days }

/**
 * Without a file, the defaults apply. With a file that we cannot read, we do not know what applies.
 */
async function readSettings(root: string): Promise<Json | undefined> {
  try {
    const settings = JSON.parse(await readFile(join(root, 'settings.json'), 'utf8'))
    return settings && typeof settings === 'object' ? settings : undefined
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? {} : undefined
  }
}

/** https://code.claude.com/docs/en/settings-reference#cleanupperioddays */
function claudeDays(settings?: Json): number | undefined {
  if (!settings) return

  const days = settings.cleanupPeriodDays ?? AGENTS.claude.cleanup!.days
  return typeof days === 'number' && days > 0 ? days : undefined
}

/** https://geminicli.com/docs/cli/session-management/#session-retention */
function geminiDays(settings?: Json): number | undefined {
  if (!settings) return

  const { enabled = true, maxAge } = settings.general?.sessionRetention ?? {}
  if (!enabled) return
  if (maxAge === undefined) return AGENTS.gemini.cleanup!.days

  const [, amount, unit] = /^(\d+)([hdw])$/.exec(String(maxAge)) ?? []

  return amount && unit ? (Number(amount) * HOURS[unit as keyof typeof HOURS]) / 24 : undefined
}
