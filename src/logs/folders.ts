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
