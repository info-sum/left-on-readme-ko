import { readFileSync } from 'node:fs'

/** The version, the links, and the author all come from package.json. */
const {
  version,
  author,
  repository = '',
  homepage = '',
  funding = '',
} = JSON.parse(readFileSync('package.json', 'utf8'))

/** A dummy link is no link. */
const realLink = (url) => (url.includes('example.com') ? '' : url)

// npm writes the address of the repository as git+https://....git, and a browser cannot open that.
const source = (repository.url ?? repository).replace(/^git\+/, '').replace(/\.git$/, '')

export const AUTHOR = author
export const VERSION = version
export const SITE = realLink(homepage).replace(/\/$/, '')

/** The names that the code for the browser can use. web/globals.d.ts has their types. */
export const DEFINE = {
  VERSION: JSON.stringify(version),
  SITE: JSON.stringify(SITE),
  REPOSITORY: JSON.stringify(realLink(source)),
  COFFEE: JSON.stringify(realLink(funding)),
}
