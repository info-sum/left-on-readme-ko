import { readdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Roots } from '../logs/folders.ts'
import { AGENT_IDS, AGENTS, perAgent } from '../shared/agents.ts'
import { firstTime } from '../shared/collections.ts'
import type { Agent, Session } from '../shared/types.ts'

export type Skill = { name: string; agent: Agent; path: string; addedAt: number }

export type AgentSetup = {
  since?: number
  used: Skill[]
  notSeen: Skill[]

  /** Added after the first saved chat, so it is too early to say if they are used. */
  recent: Skill[]
  largestInstructions?: number
}

export type Setup = Record<Agent, AgentSetup>

export async function installedSkills(roots: Roots): Promise<Skill[]> {
  const agents = AGENT_IDS.filter((agent) => AGENTS[agent].logsSkills)
  const own = agents.map((agent) => skillsIn(join(roots[agent], 'skills'), agent))

  // Codex also reads a folder that several agents share. A skill in both folders is one skill.
  const shared = skillsIn(join(dirname(roots.codex), '.agents', 'skills'), 'codex')
  const skills = (await Promise.all([...own, shared])).flat()
  const isNew = firstTime()

  return skills.filter((skill) => isNew(`${skill.agent}|${skill.name}`))
}

async function skillsIn(folder: string, agent: Agent): Promise<Skill[]> {
  const names = await readdir(folder).catch((): string[] => [])
  const visible = names.filter((name) => !name.startsWith('.'))

  const skills = await Promise.all(
    visible.map(async (name) => {
      const path = join(folder, name, 'SKILL.md')
      const file = await stat(path).catch(() => undefined)
      return file && { name, agent, path, addedAt: file.birthtimeMs || file.mtimeMs }
    }),
  )

  return skills.filter((skill) => skill !== undefined)
}

export const measureSetup = (sessions: Session[], skills: Skill[]): Setup =>
  perAgent((agent) =>
    setupOf(
      sessions.filter((session) => session.agent === agent),
      skills.filter((skill) => skill.agent === agent),
    ),
  )

function setupOf(sessions: Session[], installed: Skill[]): AgentSetup {
  const starts = sessions.flatMap((session) => session.events[0]?.at ?? [])
  if (!starts.length) return { used: [], notSeen: [], recent: [] }

  const since = starts.reduce((a, b) => Math.min(a, b))

  const usedNames = new Set(sessions.flatMap((s) => [...s.skillsUsed, ...(s.commands ?? [])]))
  const unused = installed.filter((skill) => !usedNames.has(skill.name))

  const instructionSizes = sessions
    .filter((session) => session.kind === 'main')
    .map((session) => session.instructionChars ?? 0)

  return {
    since,
    used: installed.filter((skill) => usedNames.has(skill.name)),
    notSeen: unused.filter((skill) => skill.addedAt <= since),
    recent: unused.filter((skill) => skill.addedAt > since),
    largestInstructions: instructionSizes.reduce((a, b) => Math.max(a, b), 0) || undefined,
  }
}
