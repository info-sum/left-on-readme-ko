import { request } from 'node:http'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { hostName, serve } from '../src/cli/server.ts'

let app: Awaited<ReturnType<typeof serve>>

beforeAll(async () => {
  app = await serve({ script: '', style: '', data: { text: '</script><b>' } })
})

afterAll(() => {
  app.close()
})

const get = (path: string, host?: string) =>
  new Promise<{ status?: number; body: string }>((resolve, reject) => {
    const url = new URL(app.url)

    request(
      { host: '127.0.0.1', port: url.port, path, headers: { host: host ?? url.host } },
      (response) => {
        let body = ''

        response
          .on('data', (part) => {
            body += part
          })
          .on('end', () => resolve({ status: response.statusCode, body }))
      },
    )
      .on('error', reject)
      .end()
  })

test('only the exact address works', async () => {
  const path = new URL(app.url).pathname
  expect((await get(path)).status).toBe(200)
  expect((await get('/')).status).toBe(404)
  expect((await get('/wrong')).status).toBe(404)
  expect((await get(path, 'evil.example')).status).toBe(403)
})

test('a browser that does not know our name can use localhost', async () => {
  const { pathname, port } = new URL(app.url)
  expect((await get(pathname, `localhost:${port}`)).status).toBe(200)
  expect((await get(pathname, 'localhost:1')).status).toBe(403)
})

test('the address has our name, except on a Mac that may not know it', () => {
  expect(hostName('darwin', '27.0.0')).toBe('left-on-readme.localhost')
  expect(hostName('darwin', '24.6.0')).toBe('localhost')
  expect(hostName('linux', '6.8.0')).toBe('left-on-readme.localhost')
})

test('log text cannot break out of the data block', async () => {
  expect((await get(new URL(app.url).pathname)).body).not.toContain('</script><b>')
})

test('a second review gets its own address, also when the usual port is busy', async () => {
  const other = await serve({ script: '', style: '', data: null })
  expect(new URL(other.url).port).not.toBe(new URL(app.url).port)
  expect((await get(new URL(other.url).pathname)).status).toBe(404)

  other.close()
})

test('it answers only on this computer, and on both of its own addresses', async () => {
  const { port, host, pathname } = new URL(app.url)

  for (const address of ['127.0.0.1', '::1']) {
    const status = await new Promise((resolve, reject) =>
      request({ host: address, port, path: pathname, headers: { host } }, (r) => {
        r.resume()
        resolve(r.statusCode)
      })
        .on('error', reject)
        .end(),
    )

    expect(status).toBe(200)
  }
})
