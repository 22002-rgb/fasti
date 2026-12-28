import { expect, type Page, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2027-03-02T09:20:00+01:00') })
  await page.goto('/')
  await expect(page.locator('.open').first()).toBeVisible()
})
const phone = () => test.info().project.name === 'phone'
const tray = async (page: Page) => {
  if (phone()) await page.getByRole('button', { name: 'Activities', exact: true }).click()
  return page.getByRole('region', { name: 'Activities' })
}
const go = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name }).click()

test('only the three tab names are pre-filled', async ({ page }) => {
  const t = await tray(page)
  await expect(t.getByRole('tab')).toHaveText(['Must do', 'Should do', 'Culture'])
  await expect(t.locator('.card')).toHaveCount(0)
})

test('a Must item is placed from the list, finished, and leaves', async ({ page }) => {
  const t = await tray(page)
  await t.getByPlaceholder('Add to Must do').fill('Form')
  await page.keyboard.press('Enter')
  await expect(t.locator('.card')).toHaveText(/Form/)
  if (phone()) await page.getByRole('button', { name: 'Activities', exact: true }).click()
  await page.getByRole('button', { name: 'Place Form' }).click()
  await expect(page.locator('.body')).toHaveAccessibleName(/Form, 9:30am to 10:30am/)
  await expect(page.getByRole('region', { name: 'Must today' })).toBeHidden()
  await page.getByRole('checkbox', { name: 'Form done' }).click()
  await page.getByLabel('Where did you leave off?').fill('Page 3')
  await page.getByRole('button', { name: 'Close' }).click()
  await tray(page)
  await expect(t.locator('.card')).toHaveCount(0)
  if (phone()) await page.getByRole('button', { name: 'Activities', exact: true }).click()
  await page.locator('.body').click()
  await expect(page.locator('.past-self')).toContainText('Page 3')
})

test('an activity is dragged onto the day', async ({ page }) => {
  const t = await tray(page)
  await t.getByRole('tab', { name: 'Culture' }).click()
  await t.getByPlaceholder('Add to Culture').fill('Draw')
  await page.keyboard.press('Enter')
  const box = (await t.locator('.card').boundingBox())!
  const from = { x: box.x + 60, y: box.y + 20 }
  const line = (await page.locator('.timeline').boundingBox())!
  const to = { x: line.x + 150, y: 520 }
  if (phone()) {
    const cdp = await page.context().newCDPSession(page)
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] })
    await send('touchStart', from)
    await page.waitForTimeout(500)
    for (let i = 1; i <= 10; i++)
      await send('touchMove', { x: from.x + ((to.x - from.x) * i) / 10, y: from.y + ((to.y - from.y) * i) / 10 })
    await expect(page.locator('.landing')).toBeVisible()
    await send('touchEnd')
  } else {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 10 })
    await expect(page.locator('.landing')).toBeVisible()
    await page.mouse.up()
  }
  await expect(page.locator('.block .label')).toHaveText('Draw')
  await expect(page.locator('.ghost')).toBeHidden()
  // A routine stays in its tab after use.
  await expect(t.locator('.card')).toHaveCount(1)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.block')).toHaveCount(0)
})

test('vows are held, slip only when confirmed, and count', async ({ page }) => {
  const show = async () => {
    if (phone()) await page.locator('.tally').click()
  }
  await show()
  await page.getByRole('button', { name: 'Add a vow' }).click()
  const form = page.getByRole('region', { name: 'New vow' })
  await form.getByLabel('Vow', { exact: true }).fill('No games')
  await form.getByLabel(/Days already held/).fill('40')
  await form.getByRole('button', { name: 'Add vow' }).click()
  await expect(form).toBeHidden()
  await show()
  const vota = page.getByRole('region', { name: 'Vota' })
  await expect(vota.getByText('40 days')).toBeVisible()
  await vota.getByRole('button', { name: 'No games, 8am: blank' }).click()
  await expect(vota.getByText('41 days')).toBeVisible()
  await vota.getByRole('button', { name: 'No games, 8am: held' }).click()
  await page.getByRole('button', { name: 'Slipped' }).click()
  // Nothing counts until it is confirmed. On the phone the question covers the vows.
  if (!phone()) await expect(vota.getByText('41 days')).toBeVisible()
  await page.getByRole('button', { name: 'Yes, I slipped' }).click()
  await expect(vota.getByText('0 days')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(vota.getByText('41 days')).toBeVisible()
})

test('a cycle fills the week, a holiday pauses it, and a move can carry on', async ({ page }) => {
  await page.goto('/#ordo')
  await page.getByPlaceholder('Name a new cycle').fill('Semester')
  await page.keyboard.press('Enter')
  const cycle = page.getByRole('region', { name: 'Semester' })
  await cycle.getByLabel('Repeats every').selectOption('2 weeks')
  await cycle.getByRole('button', { name: 'Add to week A Tue' }).click()
  await cycle.getByLabel('Label').fill('Lecture')
  await cycle.getByLabel('Starts').last().selectOption('10am')
  await cycle.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(cycle.getByText('Lecture')).toBeVisible()

  await go(page, 'Hodie')
  await page.locator('.body').click()
  await page.getByRole('region', { name: 'Edit block' }).getByLabel('Starts').selectOption('2pm')
  await expect(page.getByText('Just this one, or all from now?')).toBeVisible()
  await page.getByRole('button', { name: 'All from now' }).click()
  await expect(page.locator('.body')).toHaveAccessibleName(/2pm to 3pm/)

  await go(page, 'Annus')
  await page.getByRole('button', { name: 'Month', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Tuesday 16 March: 1 blocks' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tuesday 9 March', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Tuesday 16 March: 1 blocks' }).click()
  await page.getByLabel('Title').fill('Break')
  await page.getByRole('button', { name: 'Mark it' }).click()
  await expect(page.getByRole('button', { name: 'Tuesday 16 March: Break', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tuesday 30 March: 1 blocks' })).toBeVisible()
})

test('a campaign gathers hours from finished blocks, and is won', async ({ page }) => {
  await go(page, 'Expeditiones')
  await page.getByPlaceholder('Name a new campaign').fill('Piano piece')
  await page.keyboard.press('Enter')
  const panel = page.getByRole('region', { name: 'Campaign' })
  await panel.getByLabel('Weekly target').selectOption('4h')
  await panel.getByPlaceholder('New to-do for this campaign').fill('Practise')
  await page.keyboard.press('Enter')
  await panel.getByRole('button', { name: 'Pencil Practise in today' }).click()
  await go(page, 'Hodie')
  await page.getByRole('checkbox', { name: 'Practise done' }).click()
  await page.goto('/#census')
  await expect(page.getByText('Piano piece: 1h of 4h')).toBeVisible()
  await go(page, 'Expeditiones')
  await expect(page.getByText('1h of 4h this week')).toBeVisible()
  await page.locator('.campaign').click()
  await panel.getByRole('button', { name: 'Declare victory' }).click()
  await expect(page.locator('.gestae')).toContainText('Piano piece')
})
