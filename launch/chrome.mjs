import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const FLAGS = [
  '--headless=new',
  '--remote-debugging-port=0',
  '--no-first-run',
  '--use-mock-keychain',
  '--password-store=basic',
  '--hide-scrollbars',
]

/**
 * A small way to drive Chrome without a library. It has its own empty
 * profile and never opens the keychain.
 */
export class Browser {
  #process
  #profile
  #connection

  /** `now` is the time that the pages see. The seconds still pass. */
  static async open(now) {
    const browser = new Browser()
    browser.#profile = mkdtempSync(join(tmpdir(), 'left-on-readme-'))

    const args = [...FLAGS, `--user-data-dir=${browser.#profile}`, 'about:blank']
    browser.#process = spawn(CHROME, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    browser.#connection = await Connection.open(await firstPageAddress(browser.#process))
    await browser.#connection.send('Page.enable')

    await browser.#connection.send('Page.addScriptToEvaluateOnNewDocument', {
      source: clockScript(now),
    })

    return browser
  }

  setSize({ width, height, scale = 2, mobile = false }) {
    const size = { width, height, deviceScaleFactor: scale, mobile }
    return this.#connection.send('Emulation.setDeviceMetricsOverride', size)
  }

  async goTo(url) {
    const loaded = this.#connection.nextEvent('Page.loadEventFired')
    await this.#connection.send('Page.navigate', { url })
    await loaded
  }

  /** Runs a function in the page. It cannot use anything from outside, so give it what it needs. */
  async run(task, ...values) {
    const { result, exceptionDetails: problem } = await this.#connection.send('Runtime.evaluate', {
      expression: `(${task})(...${JSON.stringify(values)})`,
      awaitPromise: true,
      returnByValue: true,
    })

    if (problem) throw new Error(problem.exception?.description ?? problem.text)

    return result.value
  }

  async takePicture() {
    const { data } = await this.#connection.send('Page.captureScreenshot', { format: 'png' })
    return Buffer.from(data, 'base64')
  }

  async close() {
    this.#connection.close()
    this.#process.kill()
    await new Promise((resolve) => this.#process.on('exit', resolve))
    rmSync(this.#profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}

class Connection {
  #socket
  #lastId = 0
  #calls = new Map()
  #events = new Map()

  static async open(address) {
    const connection = new Connection()
    connection.#socket = new WebSocket(address)
    connection.#socket.onmessage = ({ data }) => connection.#receive(JSON.parse(data))

    await new Promise((resolve) => {
      connection.#socket.onopen = resolve
    })

    return connection
  }

  send(method, params = {}) {
    this.#lastId++

    const id = this.#lastId

    return new Promise((resolve, reject) => {
      this.#calls.set(id, { resolve, reject })
      this.#socket.send(JSON.stringify({ id, method, params }))
    })
  }

  nextEvent(name) {
    return new Promise((resolve) => this.#events.set(name, resolve))
  }

  close() {
    this.#socket.close()
  }

  #receive({ id, method, params, result, error }) {
    const call = this.#calls.get(id)

    this.#calls.delete(id)

    if (!call) this.#events.get(method)?.(params)
    else if (error) call.reject(new Error(error.message))
    else call.resolve(result)
  }
}

async function firstPageAddress(chrome) {
  const { host } = new URL(await debugAddress(chrome))

  // Chrome answers a moment before its first page exists.
  while (true) {
    const response = await fetch(`http://${host}/json`)
    const page = (await response.json()).find(({ type }) => type === 'page')
    if (page) return page.webSocketDebuggerUrl

    await sleep(100)
  }
}

/** Chrome writes its address into its messages. */
const debugAddress = (chrome) =>
  new Promise((resolve, reject) => {
    let output = ''

    chrome.stderr.on('data', (data) => {
      output += data
      const address = output.match(/ws:\/\/\S+/)?.[0]
      if (address) resolve(address)
    })

    chrome.on('error', reject)
  })

/** Moves the clock of a page, so the pictures look the same on every day. */
const clockScript = (now) => `{
  const RealDate = Date
  const shift = ${now.getTime()} - RealDate.now()
  window.Date = class extends RealDate {
    constructor(...values) {
      if (values.length) super(...values)
      else super(RealDate.now() + shift)
    }
    static now() {
      return RealDate.now() + shift
    }
  }
}`
