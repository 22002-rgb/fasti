import { type BrowserContext, type CDPSession, expect, type Page, test } from '@playwright/test'
import * as ece from 'http_ece'
import { createECDH, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

// One server and one owner, so this runs once, as a single story.
test.skip(({ isMobile }) => isMobile)
test.setTimeout(110_000)

const ids = new Map<Page, string>()
const sessions = new Map<Page, CDPSession>()
async function addAuthenticator(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true,
      hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
    },
  })
  ids.set(page, authenticatorId)
  sessions.set(page, cdp)
}
async function device(context: BrowserContext): Promise<Page> {
  const page = await context.newPage()
  await addAuthenticator(context, page)
  return page
}
const post = (page: Page, path: string, body: unknown) =>
  page.evaluate(async ([p, b]) => {
    const r = await fetch(`/api/${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: b as string })
    return { status: r.status, data: await r.json() }
  }, [path, JSON.stringify(body)] as const)
const addBlock = async (page: Page, label: string) => {
  await page.locator('.open').last().press('Enter')
  await page.getByRole('region', { name: 'New block' }).getByLabel('Label').fill(label)
  await page.keyboard.press('Enter')
  await expect(page.locator('.label', { hasText: label })).toBeVisible()
}

test('two devices share one Fasti, offline changes survive, and a check-in arrives', async ({ browser }) => {
  const desk = await browser.newContext()
  const hand = await browser.newContext()
  const a = await device(desk)
  const b = await device(hand)
  await a.goto('/')
  await addBlock(a, 'Made before signing in')

  expect((await post(a, 'sync', { since: 0, changes: [], timeZone: 'UTC' })).status).toBe(401)
  await a.goto('/#settings')
  await a.getByRole('button', { name: 'Create your passkey' }).click()
  await expect(a.getByRole('region', { name: 'Recovery codes' })).toBeVisible()
  const codes = (await a.locator('pre').innerText()).split('\n')
  expect(codes).toHaveLength(8)
  await a.getByRole('button', { name: 'I have saved them' }).click()
  await expect(a.getByText('Up to date')).toBeVisible()

  // Nobody else can join without a code.
  await b.goto('/#settings')
  await b.getByLabel(/enter a code/).fill('WRNG-WRNG')
  await b.getByRole('button', { name: 'Add this device' }).click()
  await expect(b.getByText('That code is wrong or has expired.')).toBeVisible()
  await a.getByRole('button', { name: 'Get a code' }).click()
  const code = await a.locator('strong').innerText()
  await b.getByLabel(/enter a code/).fill(code)
  await b.getByRole('button', { name: 'Add this device' }).click()
  await expect(b.getByText('Up to date')).toBeVisible()
  expect((await post(b, 'auth/link', {})).status).toBe(200)

  await b.goto('/#hodie')
  await expect(b.locator('.label')).toHaveText('Made before signing in')

  // A third device whose password manager already copied the passkey across.
  const synced = await browser.newContext()
  const c = await synced.newPage()
  const { credentials } = await sessions.get(a)!.send('WebAuthn.getCredentials', { authenticatorId: ids.get(a)! })
  await addAuthenticator(synced, c)
  const to = sessions.get(c)!
  for (const credential of credentials)
    await to.send('WebAuthn.addCredential', { authenticatorId: ids.get(c)!, credential })
  await c.goto('/#settings')
  await a.goto('/#settings')
  await a.reload()
  await a.getByRole('button', { name: 'Get a code' }).click()
  await c.getByLabel(/enter a code/).fill(await a.locator('strong').innerText())
  await c.getByRole('button', { name: 'Add this device' }).click()
  await expect(c.getByRole('alert')).toContainText('This device already has your passkey')
  await c.getByRole('button', { name: 'Sign in with your passkey' }).click()
  await expect(c.getByText('Up to date')).toBeVisible()
  await synced.close()

  // Offline on one, then back.
  await desk.setOffline(true)
  await a.goto('/#hodie')
  await addBlock(a, 'Made offline')
  await desk.setOffline(false)
  await a.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(b.locator('.label', { hasText: 'Made offline' })).toBeVisible({ timeout: 25_000 })

  // The passkey signs back in after signing out.
  await b.goto('/#settings')
  await b.getByRole('button', { name: 'Sign out' }).click()
  await b.getByRole('button', { name: 'Sign out and clear' }).click()
  await b.getByRole('button', { name: 'Sign in with your passkey' }).click()
  await expect(b.getByText('Up to date')).toBeVisible()
  await b.goto('/#hodie')
  await expect(b.locator('.label', { hasText: 'Made offline' })).toBeVisible()

  // A check-in is sent by the server at its time, to a stand-in push service.
  const phone = createECDH('prime256v1')
  const auth = randomBytes(16).toString('base64url')
  const got: string[] = []
  const service = createServer((req, res) => {
    const parts: Buffer[] = []
    req.on('data', (d) => parts.push(d)).on('end', () => {
      got.push(ece.decrypt(Buffer.concat(parts), { version: 'aes128gcm', privateKey: phone, authSecret: auth }).toString())
      res.writeHead(201).end()
    })
  }).listen(4599)
  const keys = { p256dh: phone.generateKeys().toString('base64url'), auth }
  await a.close()
  expect((await post(b, 'push/subscribe', { subscription: { endpoint: 'http://localhost:4599/x', keys } })).status).toBe(200)
  const soon = new Date(Date.now() + (new Date().getUTCSeconds() > 50 ? 120_000 : 60_000))
  let time = soon.getUTCHours() * 60 + soon.getUTCMinutes()
  if (time < 300) time += 1440
  const vow = (id: string) => ({
    table: 'vows',
    data: { id, name: id, times: [time], startCount: 0, active: true, updatedAt: Date.now(), deletedAt: null },
  })
  const sent = await post(b, 'sync', { since: 0, changes: [vow('No games'), vow('No scrolling')], timeZone: 'UTC' })
  expect(sent.status).toBe(200)
  await desk.close()
  await hand.close()
  await expect.poll(() => got.length, { timeout: 80_000 }).toBe(1)
  expect(JSON.parse(got[0]).body).toBe('No games, No scrolling')
  service.close()
})
