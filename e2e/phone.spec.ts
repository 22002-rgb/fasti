import { expect, type Page, test } from '@playwright/test'

test.skip(({ isMobile }) => !isMobile)
// A Tuesday morning.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2027-03-02T09:20:00+01:00') })
  await page.goto('/')
  await expect(page.locator('.open').first()).toBeVisible()
})
const add = async (page: Page, text: string) => {
  await page.keyboard.press('n')
  await page.getByLabel('What to add').fill(text)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Add' })).toBeHidden()
}

test('the phone has the day and nothing else', async ({ page }) => {
  await expect(page.getByRole('navigation', { name: 'Screens' })).toHaveCount(0)
  await expect(page.locator('.todo-list')).toHaveCount(0)
  for (const name of ['tasks', 'goals', 'calendar/month', 'review', 'days']) {
    await page.goto(`/#${name}`)
    await expect(page.getByRole('heading', { level: 1 }), name).toHaveText('Tuesday 2 March')
  }
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('region', { name: 'Notifications' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to the day' }).click()
  await expect(page.locator('.timeline')).toBeVisible()
})

test('a tap on open time offers your tasks, and a block opens to its notes', async ({ page }) => {
  await add(page, 'Essay')
  await page.locator('.open').last().click()
  await page.getByRole('group', { name: 'From your tasks' }).getByRole('button', { name: 'Essay' }).click()
  await page.locator('.body').click()
  const panel = page.locator('.panel')
  await expect(panel).toContainText('No notes yet.')
  await expect(panel.getByRole('textbox')).toHaveCount(0)
})

test('what is left of the day is ticked from it', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Add', exact: true })).toHaveCount(0)
  await expect(page.locator('.tally')).toHaveCount(0)
  // Open time adds a task too, once its time is taken off.
  await page.locator('.open').last().click()
  await page.getByLabel('What to add').fill('Essay')
  await page.getByLabel('Time').fill('')
  await page.getByRole('button', { name: /^Star it for/ }).click()
  await page.getByRole('region', { name: 'Add' }).getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.locator('.tally')).toHaveText('1 left')
  await page.locator('.tally').click()
  await page.locator('.panel').getByRole('checkbox', { name: 'Essay done' }).click()
  await expect(page.locator('.tally')).toHaveText('All done')
})
test('what is on and what is next can both be read', async ({ page }) => {
  await add(page, 'Call the dentist about the appointment 10pm 30m')
  const line = page.locator('.now-next')
  const width = (await line.locator('button').last().boundingBox())!.width
  expect(width).toBeGreaterThan(60)
  await expect(line).toContainText('10pm')
  // Beside "Finish early", the name of what is on now still has its room.
  await add(page, 'Work today 9am 2h')
  await expect(line).toContainText('Finish early')
  const name = line.getByRole('button', { name: 'Work' })
  expect(await name.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0)
  expect(await line.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
})
test('nothing is wider than the screen', async ({ page }) => {
  await add(page, 'A very long name for a block that goes on and on 10am 1h')
  for (const name of ['today', 'settings']) {
    await page.goto(`/#${name}`)
    await page.waitForTimeout(150)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0)
  }
})

test('a group shows what is inside, to tick and to move', async ({ page }) => {
  // Groups are made on the computer, so this one is put in as it would arrive from there.
  await page.evaluate(() => new Promise<void>((ok) => {
    const open = indexedDB.open('fasti')
    open.onsuccess = () => {
      const tx = open.result.transaction('activities', 'readwrite')
      const task = { tabId: 'should', kind: 'routine', dueDate: null, campaignId: null, notes: '', links: [], message: '', leftOff: '', doneAt: null, updatedAt: 1, deletedAt: null, dirty: 0 }
      for (const id of ['Stretching', 'Breakfast']) tx.objectStore('activities').put({ ...task, id, title: id })
      tx.objectStore('activities').put({ ...task, id: 'm', title: 'Morning routine', parts: ['Stretching', 'Breakfast'] })
      tx.oncomplete = () => { open.result.close(); ok() }
    }
  }))
  await page.reload()
  await page.locator('.open').last().click()
  const offered = page.getByRole('group', { name: 'From your tasks' })
  await expect(offered.getByRole('button')).toHaveText(['Morning routine'])
  await offered.getByRole('button').click()
  const parts = page.locator('.inside .part')
  await expect(parts).toHaveText(['Stretching15m', 'Breakfast15m'])
  // Held, then dragged. The page stays where it is.
  await parts.first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const box = (await parts.first().boundingBox())!
  const before = await page.evaluate(() => scrollY)
  const cdp = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: box.x + 40, y }] })
  await send('touchStart', box.y + 10)
  await page.waitForTimeout(500)
  for (let i = 1; i <= 6; i++) await send('touchMove', box.y + 10 + i * 5)
  await send('touchEnd')
  await expect(parts).toHaveText(['Breakfast15m', 'Stretching15m'])
  expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(5)
  await page.locator('.inside').getByRole('checkbox', { name: 'Breakfast done' }).tap()
  await expect(page.locator('.inside [data-done]')).toHaveText('Breakfast15m')
})
