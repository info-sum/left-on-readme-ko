/** Stops `npm publish` while package.json still has placeholder values. */
import { readFileSync } from 'node:fs'

const { repository, funding, homepage, author } = JSON.parse(readFileSync('package.json', 'utf8'))
const values = [repository.url ?? repository, funding, homepage, author.name]
const placeholders = values.filter((value) => /example\.com|example maker/i.test(value))

if (placeholders.length) {
  console.error(`Replace these in package.json first: ${placeholders.join(', ')}`)
  process.exit(1)
}
