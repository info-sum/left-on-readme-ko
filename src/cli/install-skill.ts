import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { defaultRoots, skillFolders } from '../logs/folders.ts'
import { AGENT_IDS, ALL_NAMES } from '../shared/agents.ts'
import { readSkill } from './assets.ts'
import { fail } from './terminal.ts'

/** Adds the skill to every agent on this computer. It never replaces a file. */
export async function installSkill() {
  const roots = defaultRoots()
  const folders = skillFolders()
  const agents = AGENT_IDS.filter((agent) => existsSync(roots[agent]))
  if (!agents.length) {
    return fail(`We found no coding agent on this computer. We support ${ALL_NAMES}.`)
  }

  const skill = await readSkill()

  for (const agent of agents) {
    const folder = join(folders[agent], 'left-on-readme')
    const file = join(folder, 'SKILL.md')

    await mkdir(folder, { recursive: true })

    const isAdded = await writeNewFile(file, skill)
    console.log(isAdded ? `Added ${file}` : `Kept the existing file at ${file}`)
  }

  console.log('\nNow ask your agent: "What are we?"')
}

async function writeNewFile(file: string, text: string): Promise<boolean> {
  try {
    await writeFile(file, text, { flag: 'wx' })
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false
    throw error
  }
}
