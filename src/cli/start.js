#!/usr/bin/env node
// The first file that runs. An old Node.js cannot even load the rest, so this one
// uses only what every version knows.
const [major, minor] = process.versions.node.split('.').map(Number)

// These versions can read .zst files, which Codex writes: 22.15, 23.8, and everything after 24.
if (major >= 24 || (major === 23 && minor >= 8) || (major === 22 && minor >= 15)) {
  import('./cli.js')
} else {
  console.error(
    `Left on README needs Node.js 22.15, 23.8, or newer. You have ${process.versions.node}.\nGet a newer one from https://nodejs.org, or run this:\n\n  npx -y -p node@24 -p left-on-readme left-on-readme\n`,
  )

  process.exitCode = 1
}
