import { expect, type Page, test } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname } from 'node:path'

// A server of its own, so the test can publish a new version while the app is open.
const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
}
let server: Server
let version = 1
/** While a new version is still spreading, its files are answered with the page, as a success. */
let spreading = false
/** The second version's own files, under names the first never had. */
const renamed = (name: string) => name.replace(/(index|Editor)-[\w-]+\.js/, '$1-SECOND.js')
const sha = (body: Buffer) => `sha256-${createHash('sha256').update(body).digest('base64')}`
async function second(path: string): Promise<Buffer | null> {
  const sw = String(await readFile('dist/sw.js'))
  const names = [...new Set([...sw.matchAll(/(?:index|Editor)-[\w-]+\.js/g)].map((m) => m[0]))]
  const swap = (text: string) => names.reduce((t, n) => t.replaceAll(n, renamed(n)), text)
  const file = async (name: string) => {
    const from = names.find((n) => renamed(n) === name.split('/').at(-1))
    const body = await readFile(`dist${from ? name.replace(renamed(from), from) : name}`)
    return /\.(js|html)$/.test(name) ? Buffer.from(swap(String(body))) : body
  }
  if (names.some((n) => path.endsWith(n))) return null
  if (path !== '/sw.js') return file(path)
  // Each file's own mark, worked out afresh as a build would.
  let out = swap(sw)
  for (const m of out.matchAll(/\{[^{}]*?url:"([^"]+)"[^{}]*?\}/g))
    out = out.replace(m[0], m[0].replace(/integrity:"[^"]+"/, `integrity:"${sha(await file(`/${m[1]}`))}"`).replace(/revision:"[^"]+"/, 'revision:"second"'))
  return Buffer.from(out)
}
test.beforeEach(async ({ page }) => {
  version = 1
  spreading = false
  server = createServer(async (req, res) => {
    const path = new URL(req.url!, 'http://x').pathname
    const file = path === '/' ? '/index.html' : path
    try {
      const wanted = version === 2 ? await second(file) : await readFile(`dist${file}`)
      if (!wanted) throw new Error('gone')
      const body = spreading && file.includes('SECOND') ? await second('/index.html') : wanted
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain', 'cache-control': 'no-cache' })
      res.end(body)
    } catch {
      res.writeHead(404).end()
    }
  }).listen(0)
  await page.goto(`http://localhost:${(server.address() as AddressInfo).port}/`)
  await page.evaluate(async () => void (await navigator.serviceWorker.ready))
  // A normal visit starts already in the care of the installed version.
  await page.reload()
  await expect(page.locator('.open').first()).toBeVisible()
  await page.evaluate(() => Object.assign(window, { sameVisit: true }))
})
test.afterEach(() => void server.close())

const returnToView = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')))
const sameVisit = (page: Page) => page.evaluate(() => 'sameVisit' in window)

test('an open app moves to a new version when it comes back into view', async ({ page }) => {
  await returnToView(page)
  await page.waitForTimeout(1000)
  expect(await sameVisit(page)).toBe(true)
  version = 2
  await returnToView(page)
  await expect.poll(() => sameVisit(page).catch(() => true)).toBe(false)
})

test('it waits while something is open, then moves on the next return', async ({ page }) => {
  await page.locator('.open').last().press('Enter')
  await page.getByLabel('What to add').fill('Half typed')
  version = 2
  await returnToView(page)
  await page.waitForTimeout(1500)
  expect(await sameVisit(page)).toBe(true)
  await expect(page.getByLabel('What to add')).toHaveValue('Half typed')
  await page.getByRole('button', { name: 'Close' }).click()
  await returnToView(page)
  await expect.poll(() => sameVisit(page).catch(() => true)).toBe(false)
})

test('a new version that has not fully arrived changes nothing, and is taken once it has', async ({ page }) => {
  version = 2
  spreading = true
  await returnToView(page)
  await page.waitForTimeout(1500)
  expect(await sameVisit(page)).toBe(true)
  for (let i = 0; i < 2; i++) {
    await page.reload()
    await expect(page.locator('.open').first()).toBeVisible()
  }
  spreading = false
  await returnToView(page)
  await expect.poll(() => page.evaluate(() => !!document.querySelector('script[src*=SECOND]')).catch(() => false), { timeout: 10_000 }).toBe(true)
  await expect(page.locator('.open').first()).toBeVisible()
})
