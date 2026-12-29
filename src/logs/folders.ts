import { homedir } from 'node:os'
import { join } from 'node:path'
import { AGENTS, type Agent, perAgent } from '../shared/agents.ts'

export type Roots = Record<Agent, string>

export const defaultRoots = (env = process.env): Roots =>
  perAgent((agent) => {
    const { variable, inside = '', home } = AGENTS[agent]
    const folder = env[variable]
    return folder ? join(folder, inside) : join(homedir(), home)
  })

export function skillFolders(env = process.env): Roots {
  const settings = env.XDG_CONFIG_HOME || join(homedir(), '.config')
  const roots = { ...defaultRoots(env), opencode: join(settings, 'opencode') }
  return perAgent((agent) => join(roots[agent], 'skills'))
}
