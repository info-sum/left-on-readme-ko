/**
 * Takes the pictures for Product Hunt and the README from the demo of the
 * website. All of it is sample data.
 * Run `npm run build:site` first. Set CHROME when Chrome is not at its normal place.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { Browser } from './chrome.mjs'

const DEMO = new URL('../dist-site/demo.html', import.meta.url).href
const FOLDER = fileURLToPath(new URL('../assets/screenshots/', import.meta.url))

/** Not a holiday, so the character wears no hat. */
const NOW = new Date('2026-12-30T10:00:00-08:00')

/** The size that Product Hunt asks for. */
const GALLERY = { width: 1270, height: 760 }
const PHONE = { width: 390, height: 844, scale: 3, mobile: true }

const PAGE_MS = 2600
const ANSWER_MS = 5200
const DETAILS_MS = 900

let loads = 0

mkdirSync(FOLDER, { recursive: true })

const browser = await Browser.open(NOW)

try {
  await takeAllPictures()
} finally {
  await browser.close()
}

async function takeAllPictures() {
  await openDemo('claude')
  await ask('Who keeps who waiting?')
  await save('review')

  await openDemo('claude')
  await ask('What did I leave on read?')
  await openLastDetails()
  await save('read')

  await openDemo('claude')
  await ask('Do we fight a lot?')
  await save('fights')

  await openDemo('claude')
  await ask('Do I repeat myself?')
  await openLastDetails()
  await save('repeat')

  await openDemo('claude')
  await ask('What should I do now?')
  await save('next')

  await openDemo('all')
  await ask('Who do I stop most?')
  await save('compare')

  await openDemo('claude')
  await browser.run(() => document.querySelector('main[data-active=true] header .pic').click())
  await sleep(PAGE_MS)
  await save('video')

  await openDemo('year')
  await save('year')

  await openDemo('bill')
  await save('bill')
  await browser.run(() => document.querySelector('.crew').closest('section').scrollIntoView())
  await sleep(DETAILS_MS)
  await save('crew')

  await openDemo('claude', PHONE)
  await save('phone-review')
  await ask('What did I leave on read?')
  await save('phone-read')
}

/** The number in the address makes the browser load the page again. */
async function openDemo(hash, size = GALLERY) {
  loads++
  await browser.setSize(size)
  await browser.goTo(`${DEMO}?${loads}#${hash}`)
  await sleep(PAGE_MS)
}

async function ask(question) {
  await browser.run(async (wanted) => {
    const replies = () => [...document.querySelectorAll('main[data-active=true] .replies button')]
    const find = () => replies().find((button) => button.textContent.includes(wanted))

    if (!find()) {
      replies()
        .find((button) => button.dataset.id === 'more')
        ?.click()

      await new Promise((resolve) => setTimeout(resolve, 100))
    }

    if (!find()) throw new Error(`No question "${wanted}"`)

    find().click()
  }, question)

  await sleep(ANSWER_MS)
}

/**
 * Opens the last closed row in a message, and not the explanation below it. The app keeps message
 * text behind a click.
 */
async function openLastDetails() {
  await browser.run(() => {
    const closed = 'main[data-active=true] .bubble details:not([open]) > summary'
    ;[...document.querySelectorAll(closed)].at(-1).click()
  })

  await sleep(DETAILS_MS)
}

/** A short message that is half under the header looks like a mistake in a picture. */
async function hideCutMessage() {
  await browser.run(() => {
    const header = document.querySelector('main[data-active=true] > header')
    if (!header) return

    const edge = header.getBoundingClientRect().bottom

    for (const row of document.querySelectorAll('main[data-active=true] .row')) {
      const { top, bottom, height } = row.getBoundingClientRect()
      if (top < edge && bottom > edge && height < 120) row.style.visibility = 'hidden'
    }
  })
}

async function save(name) {
  await hideCutMessage()
  writeFileSync(`${FOLDER}${name}.png`, await browser.takePicture())
  console.log(name)
}
