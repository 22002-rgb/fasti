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

/** Types into quick add, as someone would. */
async function add(page: Page, label: string, start: string, length: string) {
  await page.keyboard.press('n')
  await page.getByLabel('What to add').fill(`${label} today ${start} ${length}`)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Add' })).toBeHidden()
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
  const form = page.getByRole('region', { name: 'Add' })
  await expect(form.getByLabel('Time').locator('option:checked')).toHaveText('12pm')
  await expect(page.locator('.landing')).toBeVisible()
  await form.getByLabel('What to add').fill('Read')
  await page.keyboard.press('Enter')
  await expect(body(page, 'Read')).toHaveAccessibleName('Read, 12pm to 1pm. Edit')
})

test('drags, finds the nearest gap, and undoes', async ({ page }) => {
  await add(page, 'Work', '12pm', '2h')
  await add(page, 'Piano', '10am', '30m')
  await dragBy(page, body(page, 'Piano'), 4 * pxPer15(page), 500)
  await expect(body(page, 'Piano')).toHaveAccessibleName(/11am to 11:30am/)
  // Dropped inside Work, near its top: slides to just before it.
  await dragBy(page, body(page, 'Piano'), 5 * pxPer15(page), 500)
  await expect(body(page, 'Piano')).toHaveAccessibleName(/11:30am to 12pm/)
  await expect(page.locator('.panel')).toBeHidden()
  const undo = page.getByRole('button', { name: 'Undo last change' })
  await undo.click()
  await expect(body(page, 'Piano')).toHaveAccessibleName(/11am to 11:30am/)
  await undo.click()
  await expect(body(page, 'Piano')).toHaveAccessibleName(/10am to 10:30am/)
})

test('resizes by the edge and stops at a neighbour', async ({ page }) => {
  await add(page, 'Work', '12pm', '2h')
  await add(page, 'Piano', '10am', '1h')
  if (test.info().project.name === 'phone') {
    await body(page, 'Piano').tap()
    // Opening the card leaves both edges in reach above it.
    await expect.poll(() => block(page, 'Piano').locator('.handle').evaluateAll((all) => all.map((el) => {
      const r = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    }))).toEqual([true, true])
  }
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
  const undo = page.getByRole('button', { name: 'Undo last change' })
  await circle.click()
  await expect(circle).toBeChecked()
  await undo.click()
  await expect(circle).not.toBeChecked()

  await body(page, 'Read').click()
  const panel = page.locator('.panel')
  await panel.getByLabel('Title').fill('Read Livy')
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
  await expect(page.getByRole('button', { name: 'Undo last change' })).toBeEnabled()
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
  await page.getByRole('button', { name: 'Undo last change' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tuesday 29 December')
  await expect(page.locator('.block')).toHaveCount(0)
})

test('hours can be changed and stretch for late blocks', async ({ page }) => {
  await page.getByRole('button', { name: 'Day options' }).click()
  const panel = page.locator('.panel')
  await panel.getByText('Templates and hours').click()
  await panel.getByRole('combobox', { name: 'To', exact: true }).selectOption('9pm')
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

test('dragging across open time draws a block', async ({ page }) => {
  test.skip(test.info().project.name !== 'computer')
  const box = (await page.locator('.timeline').boundingBox())!
  const now = (await page.locator('.now').boundingBox())!
  // The now line is at 9:20am, so 100 minutes below it is 11am.
  const y = now.y + 100 * (16 / 15) + 2
  await page.mouse.move(box.x + 300, y)
  await page.mouse.down()
  await page.mouse.move(box.x + 300, y + 88, { steps: 6 })
  await page.mouse.up()
  const form = page.getByRole('region', { name: 'Add' })
  await expect(form.getByLabel('Time').locator('option:checked')).toHaveText('11am')
  await expect(form.getByLabel('Length').locator('option:checked')).toHaveText('1h 30m')
  await page.keyboard.type('Draw')
  await page.keyboard.press('Enter')
  await expect(body(page, 'Draw')).toHaveAccessibleName(/11am to 12:30pm/)
})

test('a press elsewhere only closes a card, and a swipe down closes a sheet', async ({ page }) => {
  await add(page, 'Read', '10am', '1h')
  await body(page, 'Read').click()
  const panel = page.locator('.panel')
  await expect(panel).toBeVisible()
  if (test.info().project.name === 'phone') {
    const head = (await panel.locator('.panel-head').boundingBox())!
    const cdp = await page.context().newCDPSession(page)
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: 120, y }] })
    await send('touchStart', head.y + 10)
    for (let i = 1; i <= 6; i++) await send('touchMove', head.y + 10 + i * 20)
    await send('touchEnd')
  } else {
    await page.locator('.open').last().click({ position: { x: 20, y: 20 } })
  }
  await expect(panel).toBeHidden()
  await expect(page.locator('.block')).toHaveCount(1)
})
