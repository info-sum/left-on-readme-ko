import { randomBytes, randomInt } from 'node:crypto'
import { createServer, type RequestListener, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { platform, release } from 'node:os'
import { FAVICON } from '../shared/favicon.ts'
import type { App } from './assets.ts'
import { page } from './page.ts'

/** "LEFT" on a phone keypad. */
const FAVOURITE_PORT = 5338
const ANY_PORT = 0
const NICE_NAME = 'left-on-readme.localhost'
const FIRST_TESTED_DARWIN = 27

/** Letters and digits that nobody confuses. */
const KEY_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'
const KEY_LENGTH = 10

/**
 * Serves one page on this computer. The address contains a random key, so
 * other local pages cannot guess it.
 */
export async function serve(
  content: App & { data: unknown },
): Promise<{ url: string; close: () => void }> {
  const path = `/${randomKey()}`
  let port = 0

  const opened = await openFreePort((request, response) => {
    // Another website can send a request to this computer, but not with these hosts.
    const hosts = [`${NICE_NAME}:${port}`, `localhost:${port}`]
    if (!hosts.includes(request.headers.host ?? '')) return sendError(response, 403)
    if (request.method !== 'GET' || request.url !== path) return sendError(response, 404)

    const nonce = randomBytes(16).toString('base64')
    response.writeHead(200, headersFor(nonce))
    response.end(page({ ...content, nonce, head: `<link rel="icon" href="${FAVICON}">` }))
  })

  port = opened.port

  const close = () => {
    for (const server of opened.servers) server.close()
  }

  return { url: `http://${hostName()}:${port}${path}`, close }
}

const randomKey = () =>
  Array.from({ length: KEY_LENGTH }, () => KEY_LETTERS[randomInt(KEY_LETTERS.length)]).join('')

function sendError(response: ServerResponse, status: number) {
  response.writeHead(status).end()
}

/** The page can load nothing from other addresses and send nothing to them. */
const headersFor = (nonce: string) => ({
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'content-security-policy': [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src 'nonce-${nonce}'`,
    'font-src data:',
    'img-src data: blob:',
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
})

/**
 * Chrome, Edge and Firefox open every name that ends in ".localhost" on this computer. Safari asks
 * macOS, and older versions may not know such a name. We don't ask the system for it here, because
 * that can send the name to a DNS server.
 */
export function hostName(system: string = platform(), version = release()): string {
  const isOldMac = system === 'darwin' && Number.parseInt(version, 10) < FIRST_TESTED_DARWIN
  return isOldMac ? 'localhost' : NICE_NAME
}

type Opened = { port: number; servers: Server[] }

/** Two attempts with any port, because its number can be taken for the second address. */
async function openFreePort(handler: RequestListener): Promise<Opened> {
  for (const port of [FAVOURITE_PORT, ANY_PORT]) {
    try {
      return await openPort(handler, port)
    } catch (error) {
      if (!isPortTaken(error)) throw error
    }
  }

  return openPort(handler, ANY_PORT)
}

/**
 * Browsers can use either address for "localhost", so we take both. Otherwise another
 * program could answer in our place.
 */
async function openPort(handler: RequestListener, wanted: number): Promise<Opened> {
  const first = createServer(handler)
  const second = createServer(handler)
  const port = await listen(first, wanted, '127.0.0.1')

  try {
    await listen(second, port, '::1')
    return { port, servers: [first, second] }
  } catch (error) {
    // Any other error means that this computer has no IPv6.
    if (!isPortTaken(error)) return { port, servers: [first] }

    first.close()
    throw error
  }
}

const listen = (server: Server, port: number, host: string) =>
  new Promise<number>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => resolve((server.address() as AddressInfo).port))
  })

const isPortTaken = (error: unknown) => (error as NodeJS.ErrnoException).code === 'EADDRINUSE'
