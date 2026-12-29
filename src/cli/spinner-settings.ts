import { existsSync } from 'node:fs'
import { readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

type Settings = Record<string, unknown>

/** What the setting was before we changed it, and what we wrote. */
type Note = { before?: unknown; ours: unknown }

/**
 * Adds the lines to Claude Code's settings and remembers the earlier value,
 * so `spinnerOff` can put it back.
 */
export async function spinnerOn(root: string, lines: string[]): Promise<void> {
  const file = await openSettings(root)
  const { settings } = file
  const note = await readNote(root)
  const isOurs = note && isDeepStrictEqual(settings.spinnerVerbs, note.ours)
  const before = isOurs ? note.before : settings.spinnerVerbs
  const ours = { mode: 'replace', verbs: lines }

  await writeFile(notePath(root), JSON.stringify({ before, ours } satisfies Note, null, 2))
  settings.spinnerVerbs = ours
  await saveSettings(file)
}

/**
 * False when our lines are not there, for example because the person
 * changed them. Then nothing changes.
 */
export async function spinnerOff(root: string): Promise<boolean> {
  const file = await openSettings(root)
  const { settings } = file
  const note = await readNote(root)
  if (!note || !isDeepStrictEqual(settings.spinnerVerbs, note.ours)) return false

  if (note.before === undefined) delete settings.spinnerVerbs
  else settings.spinnerVerbs = note.before

  await saveSettings(file)
  await rm(notePath(root))

  return true
}

const notePath = (root: string) => join(root, 'left-on-readme-spinner.json')

async function readNote(root: string): Promise<Note | undefined> {
  const path = notePath(root)
  return existsSync(path) ? JSON.parse(await readFile(path, 'utf8')) : undefined
}

type SettingsFile = { path: string; settings: Settings; indent: string | number }

async function openSettings(root: string): Promise<SettingsFile> {
  const link = join(root, 'settings.json')
  if (!existsSync(link)) return { path: link, settings: {}, indent: 2 }

  // Some people keep their settings in another folder, with a link to it. The link must stay.
  const path = await realpath(link)
  const text = await readFile(path, 'utf8')
  const indent = text.match(/^[ \t]+(?=")/m)?.[0] ?? 2

  return { path, settings: parseSettings(text, path), indent }
}

function parseSettings(text: string, path: string): Settings {
  let settings: unknown

  try {
    settings = JSON.parse(text)
  } catch {
    throw new Error(`${path} is not valid JSON, so we did not change it.`)
  }

  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error(`${path} has an unexpected form, so we did not change it.`)
  }

  return settings as Settings
}

/** Writes a new file and then swaps the two, so a crash never leaves half a file. */
async function saveSettings({ path, settings, indent }: SettingsFile) {
  const mode = existsSync(path) ? (await stat(path)).mode : 0o600
  const newPath = `${path}.left-on-readme`

  await writeFile(newPath, `${JSON.stringify(settings, null, indent)}\n`, { mode })
  await rename(newPath, path)
}
