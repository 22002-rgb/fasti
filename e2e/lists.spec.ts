import { expect, type Page, test } from '@playwright/test'

// A full app, as someone has after some months of use, with scrollbars that take up room as on Windows.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } })
test.skip(({ isMobile }) => isMobile)

const TODAY = '2027-03-02'
const LONG = 'Send the tax return documents to the accountant before the office closes'
const kinds = { must: 'task', should: 'routine', projects: 'project', hobbies: 'routine', looks: 'routine' }
/** Puts records straight into the device's storage, as they would arrive from another one. */
async function fill(page: Page) {
  const base = { updatedAt: 9, deletedAt: null, dirty: 0 }
  const task = (tabId: keyof typeof kinds, title: string, more = {}) => ({
    ...base, id: title, title, tabId, kind: kinds[tabId], defaultLength: 15, dueDate: null, campaignId: null,
    notes: '', links: [], message: '', leftOff: '', source: 'user', doneAt: null, star: null, starTimes: null, ...more,
  })
  const starred = { star: '2027-01-04' }
  const block = (label: string, startMin: number, lengthMin: number, activityId: string | null = null) =>
    ({ ...base, id: `b ${label}`, date: TODAY, startMin, lengthMin, label, activityId, done: false })
  await page.evaluate((rows) => new Promise<void>((ok) => {
    const open = indexedDB.open('fasti')
    open.onsuccess = () => {
      const tx = open.result.transaction(Object.keys(rows), 'readwrite')
      for (const [table, all] of Object.entries(rows)) for (const row of all) tx.objectStore(table).put(row)
      tx.oncomplete = () => ok()
    }
  }), {
    tabs: [['must', 'To-dos'], ['should', 'Routines'], ['projects', 'Projects'], ['hobbies', 'Hobbies'], ['looks', 'Aesthetics and training']]
      .map(([id, name], order) => ({ ...base, id, name, order, kind: kinds[id as keyof typeof kinds] })),
    activities: [
      task('must', LONG, { dueDate: '2027-03-01' }), task('must', 'Email Olivia', { dueDate: '2027-03-03' }), task('must', 'Bins', { star: TODAY }),
      ...['Eat with purpose', 'Siesta', 'Wind-down'].map((t) => task('should', t)),
      task('projects', 'Build store', { dueDate: '2027-03-06', campaignId: 'goal' }),
      ...['Piano', 'Read 10 pages', 'Sketching', 'Chess'].map((t) => task('hobbies', t, starred)),
      ...['Lower', 'Run'].map((t) => task('looks', t, { ...starred, starTimes: 2 })), task('looks', 'Mobility'),
    ],
    vows: ['No scrolling', 'No games before the evening'].map((name) => ({ ...base, id: name, name, times: [], startCount: 0, active: true, since: '2027-02-01' })),
    campaigns: [{ ...base, id: 'goal', title: 'Launch the online store', victory: '', startDate: '2027-01-11', deadline: '2027-09-30', milestones: [], weeklyTarget: 420, status: 'active', closedOn: null }],
    templates: [{ ...base, id: 'uni', name: 'Uni day with lab in the afternoon', hue: 0, items: [{ id: 'i', startMin: 540, lengthMin: 180, label: 'Lectures', activityId: null }] }],
    prefs: [{ ...base, id: 'rule|r', value: { id: 'r', typeId: 'uni', unit: 'week', every: 1, dates: ['2027-03-03'], until: null, made: 1 } }],
    blocks: [block('Work', 540, 120), block('Call the dentist about the appointment', 780, 15), block('Run', 1020, 60, 'Run')],
  })
  await page.reload()
}
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2027-03-02T09:20:00+01:00') })
  await page.goto('/')
  await expect(page.locator('.open').first()).toBeVisible()
  await fill(page)
  await expect(page.locator('.block').first()).toBeVisible()
})
const list = (page: Page, name: string) => page.locator('aside').getByRole('region', { name, exact: true })
const names = (page: Page, name: string) => list(page, name).locator('.todo-body > span')
const icon = (page: Page, name: string, title: string) => list(page, name).locator('.todo', { hasText: title }).locator('.lead path, .circle i')

test('each list shows a few starred tasks, and the rest in a drop-down', async ({ page }) => {
  await expect(names(page, 'To-dos')).toHaveText(['Bins'])
  await expect(names(page, 'Routines')).toHaveCount(0)
  await expect(names(page, 'Hobbies')).toHaveText(['Chess', 'Piano', 'Read 10 pages'])
  // Something late is never hidden without a word.
  const todos = list(page, 'To-dos').getByRole('button', { name: /^To-dos/ })
  await expect(todos).toHaveText('To-dos1 due2 more')
  await expect(todos).toHaveAttribute('aria-expanded', 'false')
  await todos.click()
  await expect(names(page, 'To-dos')).toHaveText(['Bins', LONG, 'Email Olivia'])
  // It stays as it was left, on the Calendar too.
  await page.reload()
  await expect(names(page, 'To-dos')).toHaveCount(3)
  await page.goto('/#calendar')
  await expect(names(page, 'To-dos')).toHaveCount(3)
  await expect(names(page, 'Routines')).toHaveCount(0)
  await list(page, 'To-dos').getByRole('button', { name: /^To-dos/ }).press('Enter')
  await expect(names(page, 'To-dos')).toHaveText(['Bins'])
})

test('the type chosen for a list shows on every task of it, starred or not', async ({ page }) => {
  await list(page, 'Hobbies').getByRole('button', { name: /^Hobbies/ }).click()
  const shape = (title: string) => icon(page, 'Hobbies', title).getAttribute('d')
  const repeat = await shape('Piano')
  expect(repeat).not.toBeNull()
  // Pressing it ticks the routine for the day.
  const piano = list(page, 'Hobbies').getByRole('checkbox', { name: 'Piano done' })
  await piano.click()
  await expect(piano).toHaveAttribute('aria-checked', 'true')
  expect(await shape('Piano')).not.toBe(repeat)
  await piano.click()
  await expect(piano).toHaveAttribute('aria-checked', 'false')

  const setType = async (type: string) => {
    await page.goto('/#tasks')
    await page.getByRole('button', { name: 'Edit lists' }).click()
    await page.getByRole('group', { name: 'Type of Hobbies' }).getByRole('button', { name: type }).click()
    await page.keyboard.press('Escape')
  }
  for (const screen of ['today', 'calendar']) {
    await setType('Project')
    await page.goto(`/#${screen}`)
    await expect(icon(page, 'Hobbies', 'Piano')).toHaveAttribute('d', /^M12 4l8 4/)
    await setType('To-do')
    await page.goto(`/#${screen}`)
    await expect(list(page, 'Hobbies').locator('.circle')).toHaveCount(4)
    await setType('Routine')
    await page.goto(`/#${screen}`)
    await expect(icon(page, 'Hobbies', 'Piano')).toHaveAttribute('d', repeat!)
  }
})

test('on the Calendar a routine is ticked for today, whatever day was last open', async ({ page }) => {
  await page.goto('/#today/2027-03-05')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Friday 5 March')
  // A day to come cannot be ticked.
  await expect(list(page, 'Hobbies').getByRole('checkbox')).toHaveCount(0)
  await page.getByRole('link', { name: 'Calendar' }).click()
  const piano = list(page, 'Hobbies').getByRole('checkbox', { name: 'Piano done' })
  await piano.click()
  await expect(piano).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('link', { name: 'Today' }).click()
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await list(page, 'Hobbies').getByRole('button', { name: /^Hobbies/ }).click()
  await expect(piano).toHaveAttribute('aria-checked', 'true')
})

/** Anything that scrolls sideways, or a label for a time or count that is cut short. */
const sideways = () => {
  const said = (e: Element) => `${e.tagName}.${e.className} ${(e.textContent ?? '').slice(0, 30)}`
  const out = document.documentElement.scrollWidth > innerWidth ? ['the page'] : []
  for (const e of document.querySelectorAll<HTMLElement>('body *')) {
    if (!e.clientWidth || !/auto|scroll/.test(getComputedStyle(e).overflowX)) continue
    if (e.scrollWidth > e.clientWidth + 1) out.push(said(e))
  }
  // In a narrow window the column has no box of its own.
  for (const box of [...document.querySelectorAll('aside, .panel')].filter((b) => b.getBoundingClientRect().width))
    for (const e of box.querySelectorAll('button, small, .typed')) {
      const r = e.getBoundingClientRect()
      if (r.width && getComputedStyle(e).visibility !== 'hidden' && r.right > box.getBoundingClientRect().right + 1) out.push(said(e))
    }
  return out
}
test('nothing scrolls sideways, in any part of any screen', async ({ page }) => {
  test.setTimeout(45_000)
  await page.evaluate(() => { localStorage['fasti-open'] = '{"must":true,"should":true,"projects":true,"hobbies":true,"looks":true,"planned":true}' })
  for (const [width, height] of [[1440, 760], [1000, 700], [640, 800]]) {
    await page.setViewportSize({ width, height })
    for (const name of ['today', 'calendar', 'calendar/month', 'calendar/year', 'tasks', 'tasks/upcoming', 'goals', 'goals/edit', 'days', 'days/uni', 'review', 'settings']) {
      await page.goto(`/#${name}`)
      await page.waitForTimeout(60)
      expect(await page.evaluate(sideways), `${name} at ${width}`).toEqual([])
    }
    await page.goto('/#tasks')
    // Undo stays beside the title, however many lists there are.
    if (width >= 1000) expect((await page.getByRole('button', { name: 'Undo last change' }).boundingBox())!.y).toBeLessThan(60)
    await page.getByRole('button', { name: 'Open Build store' }).click()
    expect(await page.evaluate(sideways), `task at ${width}`).toEqual([])
    await page.keyboard.press('Escape')
    await page.goto('/#today')
    await page.locator('.open').last().click()
    await expect(page.getByLabel('What to add')).toBeVisible()
    expect(await page.evaluate(sideways), `add at ${width}`).toEqual([])
    await page.keyboard.press('Escape')
  }
  // Names in the week's habits keep their words whole.
  await page.setViewportSize({ width: 1000, height: 700 })
  await page.goto('/#review')
  expect((await page.getByRole('rowheader', { name: 'No scrolling' }).boundingBox())!.width).toBeGreaterThan(120)
})
