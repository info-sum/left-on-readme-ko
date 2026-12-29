import { readFile } from 'node:fs/promises'

declare const APP_VERSION: string

/** The build puts the version in the code. Tests run without a build. */
export const VERSION = typeof APP_VERSION === 'string' ? APP_VERSION : ''

/** The build puts these files next to cli.js. They are read only when a command needs them. */
const readAsset = (name: string) => readFile(new URL(`./assets/${name}`, import.meta.url), 'utf8')

export const readSkill = () => readAsset('SKILL.md')

export type App = { script: string; style: string }

export async function readApp(name: 'chat' | 'mirror'): Promise<App> {
  const [script, style] = await Promise.all([readAsset(`${name}.js`), readAsset(`${name}.css`)])
  return { script, style }
}
