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
  await page.getByLabel('What to add').fill(label)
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

  await b.goto('/#today')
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
  await a.goto('/#today')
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
  await b.goto('/#today')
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
  // Blocks with a reminder due at the same moment: one saved, one from a type of day, one by the usual setting. One says never.
  const stamp = { updatedAt: Date.now(), deletedAt: null }
  const today = new Date(soon.getTime() - (time >= 1440 ? 86_400_000 : 0)).toISOString().slice(0, 10)
  const vow = (id: string) => ({
    table: 'vows',
    data: { id, name: id, times: [], startCount: 0, active: true, since: today, updatedAt: Date.now(), deletedAt: null },
  })
  const plan = (label: string) =>
    ({ id: label, label, startMin: time + 10, lengthMin: 60, remind: 10, activityId: null })
  const changes = [
    vow('No games'), vow('No scrolling'),
    { table: 'blocks', data: { ...plan('Dentist'), date: today, done: false, ...stamp } },
    { table: 'templates', data: { id: 'uni', name: 'Uni day', items: [{ ...plan('Swim'), startMin: time + 400, remind: 400 }], ...stamp } },
    { table: 'prefs', data: { id: 'rule|r', value: { id: 'r', typeId: 'uni', unit: 'day', every: 1, dates: ['2020-01-06'], until: null, made: 1 }, ...stamp } },
    { table: 'prefs', data: { id: 'daily', value: time, ...stamp } },
    { table: 'prefs', data: { id: 'remind', value: 25, ...stamp } },
    { table: 'blocks', data: { ...plan('Lunch'), startMin: time + 25, lengthMin: 5, remind: null, date: today, done: false, ...stamp } },
    { table: 'blocks', data: { ...plan('Quiet'), startMin: time + 25, lengthMin: 5, remind: -1, date: today, done: false, ...stamp } },
  ]
  const sent = await post(b, 'sync', { since: 0, changes, timeZone: 'UTC' })
  expect(sent.status).toBe(200)
  await desk.close()
  // Off the app, so its own syncing does not change the time zone under the test.
  await b.goto('/api/push/key')
  await expect.poll(() => got.length, { timeout: 80_000 }).toBeGreaterThanOrEqual(4)
  // Long enough for a wrong fifth to turn up.
  await new Promise((ok) => setTimeout(ok, 1500))
  const notices = got.map((g) => JSON.parse(g) as { title: string; body: string; date: string; checkin?: { date: string; many: boolean } })
  expect(notices.map((n) => n.title).filter((t) => !t.includes('to win the day')).sort()).toEqual(['Dentist', 'Lunch', 'Swim'])
  expect(notices.find((n) => n.title === 'Dentist')!.body).toMatch(/^In 10m · /)
  const checkin = notices.find((n) => n.title === '2 left to win the day')!
  expect(checkin).toMatchObject({ body: 'No games, No scrolling', date: today, checkin: { date: today, many: true } })

  // "All kept", pressed on the notification, is saved and reaches the devices. What was already ticked stays one tick.
  await post(b, 'sync', { since: 0, timeZone: 'UTC', changes: [
    { table: 'checkins', data: { id: `No games|${today}|0`, vowId: 'No games', date: today, time: 0, state: 'held', ...stamp } },
  ] })
  expect((await post(b, 'checkin', checkin.checkin)).status).toBe(200)
  expect((await post(b, 'checkin', { date: 'today' })).status).toBe(400)
  const { data } = await post(b, 'sync', { since: 0, changes: [], timeZone: 'UTC' })
  const answers = data.changes.filter((c: { table: string }) => c.table === 'checkins')
    .map((c: { data: { vowId: string; state: string } }) => [c.data.vowId, c.data.state]).sort()
  expect(answers).toEqual([['No games', 'held'], ['No scrolling', 'held']])
  await hand.close()
  service.close()
})
