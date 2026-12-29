import { expect, type Locator, type Page, test } from '@playwright/test'

// The calendar is only on the computer.
test.skip(({ isMobile }) => isMobile)
// A Tuesday morning.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2027-03-02T09:20:00+01:00') })
  await page.goto('/')
  await expect(page.locator('.open').first()).toBeVisible()
})
const type = async (box: Locator, text: string) => {
  await box.fill(text)
  await box.press('Enter')
}
const add = async (page: Page, text: string) => {
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Add' }).click()
  await page.getByLabel('What to add').fill(text)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Add' })).toBeHidden()
}
const week = async (page: Page) => {
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Calendar' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('1 to 7 March')
}
const lane = (page: Page, n: number) => page.locator('.lane').nth(n)
const undo = (page: Page) => page.getByRole('button', { name: 'Undo last change' }).click()
/** Drags to the middle of another day, `hours` further down. */
async function drag(page: Page, what: Locator, day: number, hours: number, release = true) {
  const from = (await what.boundingBox())!
  const to = (await lane(page, day).boundingBox())!
  const [x, y] = [from.x + from.width / 2, from.y + 8]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, y + hours * 72, { steps: 12 })
  if (release) await page.mouse.up()
}

test('a block is dragged to another day, and undone', async ({ page }) => {
  await add(page, 'Gym 11am 1h')
  await week(page)
  const gym = page.locator('.body', { hasText: 'Gym' })
  await drag(page, gym, 3, 2, false)
  await expect(lane(page, 3).locator('.landing')).toBeVisible()
  await page.mouse.up()
  await expect(gym).toHaveAccessibleName('Gym, 1pm to 2pm, Thursday 4 March. Edit')
  await expect(page.locator('.notice')).toContainText('Moved Gym to Thu 4 Mar, 1pm')
  await expect(page.locator('.panel')).toBeHidden()
  await undo(page)
  await expect(gym).toHaveAccessibleName('Gym, 11am to 12pm, Tuesday 2 March. Edit')
  // Escape puts it back mid-drag.
  await drag(page, gym, 5, 1, false)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(lane(page, 1).locator('.block')).toHaveCount(1)
})

test('a repeating block moves for that week alone, without asking', async ({ page }) => {
  await add(page, 'Gym 11am 1h every week')
  await week(page)
  await drag(page, page.locator('.body', { hasText: 'Gym' }), 4, 0)
  await expect(lane(page, 4).locator('.block')).toHaveCount(1)
  await expect(page.locator('.block')).toHaveCount(1)
  await expect(page.locator('.panel')).toHaveCount(0)
  await page.getByRole('button', { name: 'Next week' }).click()
  await expect(lane(page, 1).locator('.block')).toHaveCount(1)
})

test('time is drawn on any day, and to-dos are dropped from the side', async ({ page }) => {
  await add(page, 'Essay')
  await add(page, 'Scales #routines')
  await week(page)
  const open = lane(page, 5).locator('.open')
  const box = (await open.boundingBox())!
  const top = Math.max(box.y, 200) + 60
  await page.mouse.move(box.x + 30, top)
  await page.mouse.down()
  await page.mouse.move(box.x + 30, top + 80, { steps: 6 })
  await page.mouse.up()
  await page.getByLabel('What to add').fill('Market')
  await page.keyboard.press('Enter')
  await expect(lane(page, 5).locator('.block .label')).toHaveText('Market')

  const list = page.getByRole('region', { name: 'Tasks', exact: true })
  await drag(page, list.getByRole('button', { name: /^Essay/ }), 2, 2)
  await expect(lane(page, 2).locator('.block .label')).toHaveText('Essay')
  await expect(list.getByRole('region', { name: 'Planned' })).toContainText('Wed')
  // A routine stays, as it can go on several days.
  await drag(page, list.getByRole('button', { name: /^Scales/ }), 3, 1)
  await expect(lane(page, 3).locator('.block .label')).toHaveText('Scales')
  await expect(list.getByRole('region', { name: 'Routines' })).toContainText('Scales')
})

test('a block is set to repeat, to end, and to stop', async ({ page }) => {
  await add(page, 'Tutorial 11am 1h')
  await page.locator('.body').click()
  const panel = page.locator('.panel')
  await type(panel.getByLabel('Repeats'), 'every 2 weeks')
  await expect(page.locator('.notice')).toContainText('Tutorial repeats')
  await type(panel.getByLabel('Until'), '1 april')
  await expect(panel.getByLabel('Until')).toHaveValue('Thu 1 Apr')
  await page.goto('/#calendar/month')
  await expect(page.getByRole('button', { name: 'Tuesday 9 March', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tuesday 16 March: 1 block' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tuesday 30 March: 1 block' })).toBeVisible()
  await page.getByRole('button', { name: 'Next month' }).click()
  await expect(page.getByRole('button', { name: 'Tuesday 13 April', exact: true })).toBeVisible()
  // The same block, reached from the month, can stop repeating there.
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await page.getByRole('button', { name: 'Tuesday 16 March: 1 block' }).click()
  await panel.getByRole('button', { name: /^Tutorial/ }).click()
  await type(panel.getByLabel('Repeats'), 'never')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Tuesday 16 March: 1 block' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tuesday 30 March', exact: true })).toBeVisible()
  await undo(page)
  await expect(page.getByRole('button', { name: 'Tuesday 30 March: 1 block' })).toBeVisible()
})

test('a block changes day from its card, sliding if the time is taken', async ({ page }) => {
  await add(page, 'Dinner tomorrow 7pm 1h')
  await add(page, 'Call 7pm 30m')
  await page.locator('.body').click()
  const panel = page.locator('.panel')
  await type(panel.getByLabel('Day'), 'tomorrow')
  await expect(page.locator('.notice')).toContainText('Moved Call to Tomorrow, 6:30pm')
  await expect(panel.getByLabel('Day')).toHaveValue('Tomorrow')
  await expect(page.locator('.block')).toHaveCount(0)
})

test('holidays, deadlines and things due are shown together', async ({ page }) => {
  await add(page, 'Essay thu')
  await page.goto('/#goals/edit')
  await page.getByRole('textbox', { name: 'New goal' }).fill('Thesis')
  await page.getByLabel('Deadline').fill('4 march')
  await page.getByRole('button', { name: 'Set goal' }).click()
  await page.goto('/#calendar/month')
  await page.getByRole('button', { name: /^Thursday 4 March/ }).click()
  await page.getByText('Mark a holiday or date').click()
  await page.getByLabel('Name').fill('Break')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Thursday 4 March: Break, Thesis deadline, Essay due' })).toBeVisible()
  await page.getByRole('button', { name: 'Week', exact: true }).click()
  const marks = page.locator('.marks').filter({ hasText: 'Essay' })
  await expect(marks).toContainText('Break')
  await expect(marks).toContainText('Thesis')
  await marks.getByRole('button', { name: 'Essay' }).click()
  await expect(page.getByRole('region', { name: 'Essay' })).toBeVisible()
})
