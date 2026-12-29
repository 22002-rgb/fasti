import { expect, type Page, test } from '@playwright/test'

test.skip(({ isMobile }) => !isMobile)
// A Tuesday morning.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2027-03-02T09:20:00+01:00') })
  await page.goto('/')
  await expect(page.locator('.open').first()).toBeVisible()
})
const add = async (page: Page, text: string) => {
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByLabel('What to add').fill(text)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Add' })).toBeHidden()
}

test('the phone has the day and nothing else', async ({ page }) => {
  await expect(page.getByRole('navigation', { name: 'Screens' })).toHaveCount(0)
  await expect(page.locator('.todo-list')).toHaveCount(0)
  for (const name of ['tasks', 'goals', 'calendar/month', 'review', 'patterns']) {
    await page.goto(`/#${name}`)
    await expect(page.getByRole('heading', { level: 1 }), name).toHaveText('Tuesday 2 March')
  }
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('region', { name: 'Notifications' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to the day' }).click()
  await expect(page.locator('.timeline')).toBeVisible()
})

test('a tap on open time offers your tasks, and a block opens to its time', async ({ page }) => {
  await add(page, 'Essay')
  await page.locator('.open').last().click()
  await page.getByRole('group', { name: 'From your tasks' }).getByRole('button', { name: 'Essay' }).click()
  await page.locator('.body').click()
  const panel = page.locator('.panel')
  await expect(panel.locator('label')).toHaveText(['Starts', 'Length'])
  await panel.getByLabel('Length').fill('1h')
  await panel.getByLabel('Length').press('Enter')
  await expect(page.locator('.block')).toContainText('1h')
})

test('a check-in is answered in one press', async ({ page }) => {
  await page.locator('.tally').click()
  await page.getByRole('button', { name: 'Add a habit' }).click()
  const form = page.getByRole('region', { name: 'New habit' })
  await form.getByLabel('Habit', { exact: true }).fill('No games')
  await form.getByRole('button', { name: 'Add habit' }).click()
  await expect(form).toBeHidden()
  await page.locator('.due-now').getByRole('button').click()
  await expect(page.locator('.due-now')).toBeHidden()
  await expect(page.locator('.tally')).toContainText('1/4')
})

test('the day can be closed and the next one planned in bed', async ({ page }) => {
  await add(page, 'Essay')
  await page.clock.setSystemTime(new Date('2027-03-02T21:20:00+01:00'))
  await page.reload()
  await page.getByRole('link', { name: 'Close the day' }).click()
  await page.getByLabel('What did you accomplish?').fill('Rested')
  await page.getByRole('link', { name: 'Plan Wednesday' }).click()
  await page.getByLabel('What kind of day do you want?').fill('Early')
  await page.locator('.open').first().click()
  await page.getByRole('group', { name: 'From your tasks' }).getByRole('button', { name: 'Essay' }).click()
  await expect(page.locator('.block .label')).toHaveText('Essay')
  await page.getByRole('button', { name: 'Close the day' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tuesday 2 March')
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.locator('.aim')).toHaveText('Early')
})

test('nothing is wider than the screen', async ({ page }) => {
  await add(page, 'A very long name for a block that goes on and on 10am 1h')
  for (const name of ['today', 'close', 'close/2027-03-02/plan', 'settings']) {
    await page.goto(`/#${name}`)
    await page.waitForTimeout(150)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0)
  }
})
