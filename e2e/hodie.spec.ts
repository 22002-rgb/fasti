import { expect, type Locator, type Page, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-29T09:20:00+01:00') })
  await page.goto('/')
  await expect(page.getByRole('button', { name: /^Open/ }).first()).toBeVisible()
})

const block = (page: Page, label: string) =>
  page.locator('.block').filter({ has: page.locator('.label', { hasText: label }) })
const body = (page: Page, label: string) => block(page, label).locator('.body')
const pxPer15 = (page: Page) => (page.viewportSize()!.width >= 900 ? 16 : 20)

async function add(page: Page, label: string, start: string, length: string, ink = false) {
  // Enter on open time opens the form wherever the page is scrolled.
  await page.getByRole('button', { name: /^Open/ }).last().press('Enter')
  const form = page.getByRole('region', { name: 'New block' })
  await form.getByLabel('Label').fill(label)
  await form.getByLabel('Length').selectOption('15m')
  await form.getByLabel('Starts').selectOption(start)
  await form.getByLabel('Length').selectOption(length)
  if (ink) await form.getByRole('radio', { name: 'Ink: fixed' }).check()
  await form.getByRole('button', { name: 'Add block' }).click()
  await expect(form).toBeHidden()
  await expect(block(page, label)).toBeVisible()
}

/** Drags with a mouse, or with real touch events on the phone. */
async function dragBy(page: Page, target: Locator, dy: number, holdMs: number, release = true) {
  await target.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const box = (await target.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const steps = 12
  if (test.info().project.name === 'computer') {
    await page.mouse.move(x, y)
    await page.mouse.down()
    for (let i = 1; i <= steps; i++) await page.mouse.move(x, y + (dy * i) / steps)
    if (release) await page.mouse.up()
    return
  }
  const cdp = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at === undefined ? [] : [{ x, y: at }] })
  await send('touchStart', y)
  if (holdMs) await page.waitForTimeout(holdMs)
  for (let i = 1; i <= steps; i++) {
    await send('touchMove', y + (dy * i) / steps)
    await page.waitForTimeout(16)
  }
  if (release) await send('touchEnd')
}

test('starts empty, on the right date', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tuesday 29 December')
  await expect(page.locator('.block')).toHaveCount(0)
  await expect(page.getByText('tap to add')).toBeVisible()
})

test('tapping open time adds a block there', async ({ page }) => {
  const open = page.getByRole('button', { name: /^Open 9:30am/ })
  // 12pm is 150 minutes below 9:30am.
  await open.click({ position: { x: 80, y: 10 * pxPer15(page) + 5 } })
  const form = page.getByRole('region', { name: 'New block' })
  await expect(form.getByLabel('Starts').locator('option:checked')).toHaveText('12pm')
  await form.getByLabel('Label').fill('Read')
  await page.keyboard.press('Enter')
  await expect(body(page, 'Read')).toHaveAccessibleName('Read, 12pm to 1pm. Edit')
})

test('drags, finds the nearest gap, and undoes', async ({ page }) => {
  await add(page, 'Work', '12pm', '2h', true)
  await add(page, 'Piano', '10am', '30m')
  await dragBy(page, body(page, 'Piano'), 4 * pxPer15(page), 500)
  await expect(body(page, 'Piano')).toHaveAccessibleName(/11am to 11:30am/)
  // Dropped inside Work, near its top: slides to just before it.
  await dragBy(page, body(page, 'Piano'), 5 * pxPer15(page), 500)
  await expect(body(page, 'Piano')).toHaveAccessibleName(/11:30am to 12pm/)
  await expect(page.getByRole('region', { name: 'Edit block' })).toBeHidden()
  const undo = page.getByRole('button', { name: 'Undo' })
  await undo.click()
  await expect(body(page, 'Piano')).toHaveAccessibleName(/11am to 11:30am/)
  await undo.click()
  await expect(body(page, 'Piano')).toHaveAccessibleName(/10am to 10:30am/)
})

test('resizes by the edge and stops at a neighbour', async ({ page }) => {
  await add(page, 'Work', '12pm', '2h')
  await add(page, 'Piano', '10am', '1h')
  if (test.info().project.name === 'phone') await body(page, 'Piano').tap()
  await dragBy(page, block(page, 'Piano').locator('.handle.end'), 2 * pxPer15(page), 0)
  await expect(body(page, 'Piano')).toHaveAccessibleName(/10am to 11:30am/)
  await dragBy(page, block(page, 'Piano').locator('.handle.end'), 9 * pxPer15(page), 0)
  await expect(body(page, 'Piano')).toHaveAccessibleName(/10am to 12pm/)
  await dragBy(page, block(page, 'Piano').locator('.handle.start'), 2 * pxPer15(page), 0)
  await expect(body(page, 'Piano')).toHaveAccessibleName(/10:30am to 12pm/)
})

test('marks done, edits, deletes, and undoes each', async ({ page }) => {
  await add(page, 'Read', '10am', '1h')
  const circle = page.getByRole('checkbox', { name: 'Read done' })
  const undo = page.getByRole('button', { name: 'Undo' })
  await circle.click()
  await expect(circle).toBeChecked()
  await undo.click()
  await expect(circle).not.toBeChecked()

  await body(page, 'Read').click()
  const panel = page.getByRole('region', { name: 'Edit block' })
  await panel.getByLabel('Label').fill('Read Livy')
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(block(page, 'Read Livy')).toBeVisible()
  await undo.click()
  await expect(page.locator('.label')).toHaveText('Read')

  await body(page, 'Read').click()
  await panel.getByRole('button', { name: 'Delete' }).click()
  await expect(page.locator('.block')).toHaveCount(0)
  await undo.click()
  await expect(block(page, 'Read')).toBeVisible()
})

test('Escape cancels a drag', async ({ page }) => {
  test.skip(test.info().project.name !== 'computer')
  await add(page, 'Read', '10am', '1h')
  await dragBy(page, body(page, 'Read'), 100, 0, false)
  await expect(page.locator('.landing')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(body(page, 'Read')).toHaveAccessibleName(/10am to 11am/)
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled()
})

test('a swipe that starts on a block scrolls and moves nothing', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone')
  await add(page, 'Read', '1pm', '2h')
  await body(page, 'Read').evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const before = await page.evaluate(() => scrollY)
  await dragBy(page, body(page, 'Read'), -200, 0)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before + 100)
  await expect(body(page, 'Read')).toHaveAccessibleName(/1pm to 3pm/)
})

test('holding then dragging does not scroll the page', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone')
  await add(page, 'Read', '1pm', '1h')
  await body(page, 'Read').evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const before = await page.evaluate(() => scrollY)
  await dragBy(page, body(page, 'Read'), -80, 500)
  // Centring can round by a pixel; a leaked scroll would be about 80.
  expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(5)
  await expect(body(page, 'Read')).toHaveAccessibleName(/12pm to 1pm/)
})

test('days are separate, and undo returns to the day it changed', async ({ page }) => {
  await add(page, 'Read', '10am', '1h')
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Wednesday 30 December')
  await expect(page.locator('.block')).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tuesday 29 December')
  await expect(page.locator('.block')).toHaveCount(0)
})

test('hours can be changed and stretch for late blocks', async ({ page }) => {
  await page.getByRole('button', { name: 'Options' }).click()
  const panel = page.getByRole('region', { name: 'Day options' })
  await panel.getByLabel('To').selectOption('9pm')
  await expect(page.locator('.hour').last()).toHaveText('9pm')
  await panel.getByRole('button', { name: 'Close' }).click()
  await add(page, 'Film', '11pm', '2h')
  await expect(page.locator('.hour').last()).toHaveText('1am')
})

test('blocks survive a reload with no connection', async ({ page, context }) => {
  await add(page, 'Read', '10am', '1h')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload()
  await expect(block(page, 'Read')).toBeVisible()
  await add(page, 'Draw', '2pm', '1h')
  await page.reload()
  await expect(block(page, 'Draw')).toBeVisible()
})
