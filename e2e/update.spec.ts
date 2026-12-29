import { expect, type Page, test } from '@playwright/test'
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
test.beforeEach(async ({ page }) => {
  version = 1
  server = createServer(async (req, res) => {
    const path = new URL(req.url!, 'http://x').pathname
    const file = path === '/' ? '/index.html' : path
    try {
      const body = await readFile(`dist${file}`)
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain', 'cache-control': 'no-cache' })
      res.end(file === '/sw.js' ? `${body}\n// version ${version}` : body)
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
