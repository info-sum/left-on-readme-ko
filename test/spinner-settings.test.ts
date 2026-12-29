import {
  existsSync,
  mkdtempSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { spinnerOff, spinnerOn } from '../src/cli/spinner-settings.ts'

const folder = () => mkdtempSync(join(tmpdir(), 'lor-'))
const settings = (root: string) => join(root, 'settings.json')
const read = (root: string) => JSON.parse(readFileSync(settings(root), 'utf8'))

test('on and off leave the file as it was', async () => {
  for (const before of [
    { model: 'x', hooks: { Stop: [] } },
    { spinnerVerbs: { mode: 'append', verbs: ['Baking'] }, model: 'x' },
  ]) {
    const root = folder()
    const text = `${JSON.stringify(before, null, 4)}\n`

    writeFileSync(settings(root), text, { mode: 0o600 })
    await spinnerOn(root, ['One'])
    await spinnerOn(root, ['Two'])

    expect(read(root)).toEqual({ ...before, spinnerVerbs: { mode: 'replace', verbs: ['Two'] } })
    expect(statSync(settings(root)).mode & 0o777).toBe(0o600)
    expect(await spinnerOff(root)).toBe(true)
    expect(readFileSync(settings(root), 'utf8')).toBe(text)
    expect(await spinnerOff(root)).toBe(false)
  }
})

test('lines that the person changed later stay', async () => {
  const root = folder()
  await spinnerOn(root, ['One'])
  writeFileSync(settings(root), '{"spinnerVerbs":{"mode":"replace","verbs":["Mine"]}}')

  expect(await spinnerOff(root)).toBe(false)
  expect(read(root).spinnerVerbs.verbs).toEqual(['Mine'])

  await spinnerOn(root, ['Two'])
  await spinnerOff(root)

  expect(read(root).spinnerVerbs.verbs).toEqual(['Mine'])
})

test('a broken file is not changed, and a linked file stays a link', async () => {
  const broken = folder()
  writeFileSync(settings(broken), '{ // comment')

  await expect(spinnerOn(broken, ['One'])).rejects.toThrow('not valid JSON')
  expect(readFileSync(settings(broken), 'utf8')).toBe('{ // comment')
  expect(existsSync(join(broken, 'left-on-readme-spinner.json'))).toBe(false)

  const real = folder()
  const root = folder()

  writeFileSync(settings(real), '{}')
  symlinkSync(settings(real), settings(root))
  await spinnerOn(root, ['One'])

  expect(read(real).spinnerVerbs.verbs).toEqual(['One'])
})
