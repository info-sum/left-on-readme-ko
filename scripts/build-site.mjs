import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { page } from '../src/cli/page.ts'
import { FAVICON } from '../src/shared/favicon.ts'
import { demoMirror } from '../web/demo/mirror.ts'
import { demoWithYear } from '../web/demo/year.ts'
import { bundleForBrowser, loadComponent } from './bundle.mjs'
import { AUTHOR, DEFINE, SITE } from './project.mjs'

const NAME = 'Left on README'
const TITLE = `${NAME}: how do you treat your coding agents?`

const ABOUT =
  'Reads the chats that Claude Code, Codex and other coding agents save on your computer, and tells you who keeps who waiting, what you left on read, and what it all cost.'

const PICTURES = ['og.png', ...[420, 600, 780].map((width) => `demo-phone-${width}.webp`)]

const PICTURE_TEXT =
  'How do you treat your coding agents? Three cartoon speech bubbles with different moods.'

/** Runs before the first paint, so a friend's link never flashes the normal page. */
const EARLY_SCRIPT = `
const classes = document.documentElement.classList
classes.add('js')
if (/^#[a-z]+-[a-z-]+-[0-9a-v]{8,60}$/.test(location.hash)) classes.add('friend')`

const WITHOUT_SCRIPTS =
  '<noscript><style>.command button,#next-label{display:none}.command{padding-block:1rem;padding-right:1.25rem}</style></noscript>'

/** Writes the website to dist-site/. It is only files, so every static host works. */
export async function buildSite({ chat, mirror }) {
  rmSync('dist-site', { recursive: true, force: true })
  mkdirSync('dist-site')

  for (const file of PICTURES) {
    copyFileSync(`assets/${file}`, `dist-site/${file}`)
  }

  copyFileSync('THIRD_PARTY.txt', 'dist-site/third-party.txt')

  const [home, legal] = await Promise.all([
    bundleForBrowser('web/site/client/main.ts', DEFINE),
    bundleForBrowser('web/site/styles/legal.css'),
  ])

  await writeHomePage(home)
  writeLegalPage('privacy', 'Privacy policy', legal.style)
  writeLegalPage('terms', 'Terms of use', legal.style)
  writeDemo('demo', chat, demoWithYear(), 'Try Left on README on sample data.')
  writeDemo('mirror', mirror, demoMirror(), 'Try the Prompt Mirror on sample data.')
}

const write = (name, html) => writeFileSync(`dist-site/${name}.html`, html)

async function writeHomePage({ script, style }) {
  const { homePage } = await loadComponent('web/site/home-page.tsx', DEFINE)

  const head = [
    metaTags({
      path: '',
      description: ABOUT,
      policy: {
        'script-src': "'unsafe-inline'",
        'frame-src': "'self'",
        'img-src': "'self' data: blob:",
      },
    }),
    '<meta name="theme-color" content="#ffd84f">',
    previewCard(),
    `<style>${style}</style>`,
    `<script>${EARLY_SCRIPT}</script>`,
    WITHOUT_SCRIPTS,
  ]

  const body = `${homePage()}<script>(()=>{'use strict';${script}})()</script>`

  write('index', document(TITLE, head, body))
}

/**
 * The text of these pages is in web/site, with places for the name and the address of the author.
 */
function writeLegalPage(name, title, style) {
  const text = readFileSync(`web/site/${name}.html`, 'utf8')
    .replaceAll('{{NAME}}', AUTHOR.name)
    .replaceAll('{{ISSUES}}', `${JSON.parse(DEFINE.REPOSITORY)}/issues`)
    .replaceAll('{{PRIVATE}}', `${JSON.parse(DEFINE.REPOSITORY)}/security/advisories/new`)

  const description = `The ${title.toLowerCase()} of ${NAME}, a command-line tool that runs on your computer.`
  const head = [metaTags({ path: `${name}.html`, description }), `<style>${style}</style>`]

  write(name, document(`${title}, ${NAME}`, head, text))
}

function writeDemo(name, app, data, description) {
  const policy = { 'script-src': "'unsafe-inline'" }
  const head = metaTags({ path: `${name}.html`, description, policy })
  write(name, page({ ...app, data: { ...data, demo: true }, head }))
}

const document = (title, head, body) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${head.join('\n')}
</head>
<body>${body}</body>
</html>`

function metaTags({ path, description, policy = {} }) {
  const rules = {
    'default-src': "'none'",
    'style-src': "'unsafe-inline'",
    'font-src': 'data:',
    'img-src': 'data: blob:',
    // The pages send nothing. Tools such as Lighthouse read robots.txt from inside the page.
    'connect-src': "'self'",
    ...policy,
  }

  const text = Object.entries(rules)
    .map((rule) => rule.join(' '))
    .join('; ')

  const canonical = SITE ? `\n<link rel="canonical" href="${SITE}/${path}">` : ''

  return `<meta http-equiv="Content-Security-Policy" content="${text}">
<meta name="description" content="${description}">
<link rel="icon" href="${FAVICON}">${canonical}`
}

function previewCard() {
  const facts = {
    'og:type': 'website',
    'og:site_name': NAME,
    'og:title': TITLE,
    'og:description': ABOUT,
    // A picture needs a complete address, so it exists only when the website has one.
    ...(SITE && {
      'og:url': `${SITE}/`,
      'og:image': `${SITE}/og.png`,
      'og:image:width': 1200,
      'og:image:height': 630,
      'og:image:alt': PICTURE_TEXT,
    }),
  }

  const tags = Object.entries(facts).map(
    ([name, value]) => `<meta property="${name}" content="${value}">`,
  )

  if (SITE) tags.push('<meta name="twitter:card" content="summary_large_image">')

  return tags.join('\n')
}
