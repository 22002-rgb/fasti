import { expect, type Page, test } from '@playwright/test'

// A Tuesday morning.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2027-03-02T09:20:00+01:00') })
  await page.goto('/')
  await expect(page.locator('.open').first()).toBeVisible()
})
const phone = () => test.info().project.name === 'phone'
const todo = async (page: Page) => {
  const list = page.getByRole('region', { name: 'To do', exact: true })
  if (phone() && !(await list.locator('.todo-list').isVisible())) await page.locator('.pull').click()
  return list
}
const go = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name, exact: true }).click()
const add = async (page: Page, text: string) => {
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Add' }).click()
  await page.getByLabel('What to add').fill(text)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Add' })).toBeHidden()
}
const undo = (page: Page) => page.getByRole('button', { name: 'Undo last change' }).click()
const label = (page: Page) => page.locator('.block .label')

test('job 1: a dated task is one press and one line, from any screen', async ({ page }) => {
  await go(page, 'Goals')
  await add(page, 'submit form fri')
  await expect(page.locator('.notice')).toContainText('Added submit form to Must do')
  await go(page, 'Tasks')
  await expect(page.getByLabel('Rename submit form')).toHaveValue('submit form')
  await expect(page.getByRole('button', { name: 'Due date of submit form' })).toHaveText('Fri 5 Mar')
})

test('job 2: a timed line goes straight onto the day, sliding if the time is taken', async ({ page }) => {
  await add(page, 'gym 6pm 1h')
  await expect(page.locator('.body')).toHaveAccessibleName(/gym, 6pm to 7pm/)
  await page.keyboard.press('n')
  await page.getByLabel('What to add').fill('film 6pm 2h')
  await expect(page.getByText('gym is there, so Today, 7pm to 9pm')).toBeVisible()
  await expect(page.locator('.landing')).toBeAttached()
  await page.keyboard.press('Enter')
  await expect(page.locator('.body').last()).toHaveAccessibleName(/film, 7pm to 9pm/)
})

test('job 3: one tick finishes a task, and its block', async ({ page }) => {
  await add(page, 'Form')
  const list = await todo(page)
  await list.getByRole('button', { name: 'Place Form' }).click()
  await expect(page.locator('.body')).toHaveAccessibleName(/Form, 9:30am to 10:30am/)
  await expect(list.getByRole('region', { name: 'Planned' })).toContainText('9:30am')
  await list.getByRole('checkbox', { name: 'Form done' }).click()
  await expect(list.getByText('Form')).toBeHidden()
  await expect(page.locator('.block')).toHaveAttribute('data-done', '')
  await undo(page)
  await expect(list.getByText('Form')).toBeVisible()
  await expect(page.locator('.block')).not.toHaveAttribute('data-done', '')
})

test('job 4: a fortnightly block is one line, and holidays still pause it', async ({ page }) => {
  await add(page, 'Lecture today 10am 2h every 2 weeks')
  await expect(page.locator('.block')).toHaveAttribute('data-ink', '')
  await page.locator('.body').click()
  await page.locator('.panel').getByLabel('Starts').selectOption('2pm')
  await expect(page.getByText('Just this one, or all from now?')).toBeVisible()
  await page.getByRole('button', { name: 'All from now' }).click()
  await expect(page.locator('.body')).toHaveAccessibleName(/2pm to 4pm/)

  await page.goto('/#calendar/month')
  await expect(page.getByRole('button', { name: 'Tuesday 9 March', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Tuesday 16 March: 1 block' }).click()
  await page.getByText('Mark a holiday or date').click()
  await page.getByRole('region', { name: 'Tuesday 16 March' }).getByLabel('Name').fill('Break')
  await page.getByRole('button', { name: 'Mark it' }).click()
  await expect(page.getByRole('button', { name: 'Tuesday 16 March: Break', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tuesday 30 March: 1 block' })).toBeVisible()
})

test('job 5: one press answers a check-in for every habit', async ({ page }) => {
  const show = async () => {
    if (phone() && !(await page.locator('.habits').isVisible())) await page.locator('.tally').click()
  }
  for (const [name, days] of [['No games', '40'], ['No scrolling', '3']]) {
    await show()
    await page.getByRole('button', { name: 'Add a habit' }).click()
    const form = page.getByRole('region', { name: 'New habit' })
    await form.getByLabel('Habit', { exact: true }).fill(name)
    await form.getByLabel('Days already held').fill(days)
    await form.getByRole('button', { name: 'Add habit' }).click()
    await expect(form).toBeHidden()
  }
  await expect(page.getByRole('group', { name: '8am check-in' })).toContainText('No games, No scrolling')
  await page.getByRole('button', { name: 'All held' }).click()
  await expect(page.getByRole('group', { name: '8am check-in' })).toBeHidden()
  await show()
  const habits = page.locator('.habits')
  await expect(habits.getByText('41 days')).toBeVisible()
  await expect(habits.getByText('4 days')).toBeVisible()

  // A slip counts only once confirmed.
  await habits.getByRole('button', { name: 'No games, 8am: held' }).click()
  await page.getByRole('button', { name: 'Slipped' }).click()
  await page.getByRole('button', { name: 'Yes, I slipped' }).click()
  await expect(habits.getByText('0 days')).toBeVisible()
  await undo(page)
  await show()
  await expect(habits.getByText('41 days')).toBeVisible()
})

test('a wrong guess is put right from its tag', async ({ page }) => {
  await page.keyboard.press('n')
  const form = page.getByRole('region', { name: 'Add' })
  await form.getByLabel('What to add').fill('friday night dinner')
  await expect(form.getByLabel('Day').locator('option:checked')).toHaveText('Fri 5 Mar')
  await form.getByLabel('Day').selectOption('No date')
  await form.getByLabel('List').selectOption('Culture')
  await form.getByRole('button', { name: 'Add', exact: true }).click()
  await page.goto('/#tasks/culture')
  await expect(page.getByLabel('Rename friday night dinner')).toBeVisible()
  // Typing a day afterwards wins over the menu.
  await page.keyboard.press('n')
  await form.getByLabel('Day').selectOption('Tomorrow')
  await form.getByLabel('What to add').fill('tea sat')
  await expect(form.getByLabel('Day').locator('option:checked')).toHaveText('Sat 6 Mar')
  // A repeat needs a time, and says so instead of guessing.
  await form.getByLabel('What to add').fill('tea every week')
  await page.keyboard.press('Enter')
  await expect(form.getByRole('status')).toContainText('Add a time')
})

test('quick add uses what is already on a list', async ({ page }) => {
  await add(page, 'Piano #should 45m')
  await page.locator('.open').last().press('Enter')
  await page.getByRole('group', { name: 'From your lists' }).getByRole('button', { name: 'Piano' }).click()
  await expect(label(page)).toHaveText('Piano')
  await page.locator('.body').click()
  // Linked, so its notes and goal come with it.
  await expect(page.locator('.panel summary')).toBeVisible()
})

test('search finds, jumps and adds', async ({ page }) => {
  await add(page, 'Read Livy 2pm')
  const find = async (text: string) => {
    if (phone()) await page.getByRole('button', { name: 'Search' }).click()
    else await page.keyboard.press('Control+k')
    await page.getByRole('combobox', { name: 'Search' }).fill(text)
  }
  await find('12 march')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Friday 12 March')
  await find('livy')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tuesday 2 March')
  await expect(page.getByRole('region', { name: 'Read Livy' })).toBeVisible()
  await page.keyboard.press('Escape')
  await find('review')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'The week ahead' })).toBeVisible()
  await find('Buy milk')
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('What to add')).toHaveValue('Buy milk')
  await page.keyboard.press('Enter')
  await expect(page.locator('.notice')).toContainText('Added Buy milk')
})

test('tasks are renamed, dated, finished and brought back in place', async ({ page }) => {
  await add(page, 'Esay')
  await go(page, 'Tasks')
  await page.getByLabel('Rename Esay').fill('Essay')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Due date of Essay' }).click()
  await page.getByRole('button', { name: 'Tomorrow' }).click()
  await page.getByRole('link', { name: 'Upcoming' }).click()
  await expect(page.getByRole('region', { name: 'Tomorrow' }).getByLabel('Rename Essay')).toBeVisible()
  await page.getByRole('checkbox', { name: 'Essay done' }).click()
  await page.getByRole('link', { name: 'Done' }).click()
  await page.getByRole('checkbox', { name: 'Essay done' }).click()
  await page.getByRole('link', { name: 'All', exact: true }).click()
  await expect(page.getByLabel('Rename Essay')).toBeVisible()
})

test('only the three list names are pre-filled, and lists can change', async ({ page }) => {
  await go(page, 'Tasks')
  const views = page.getByRole('navigation', { name: 'Task views' })
  await expect(views.getByRole('link')).toHaveText(['All', 'Today', 'Upcoming', 'Must do', 'Should do', 'Culture', 'Done'])
  await expect(page.getByText('Nothing here.')).toBeVisible()
  await page.getByRole('button', { name: 'Edit lists' }).click()
  await page.getByPlaceholder('New list').fill('Errands')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Move Errands up' }).click()
  await page.getByRole('button', { name: 'Remove Culture' }).click()
  await expect(views.getByRole('link')).toHaveText(['All', 'Today', 'Upcoming', 'Must do', 'Should do', 'Errands', 'Done'])
})

test('notes, checklist, links and the left-off line live on the card', async ({ page }) => {
  await add(page, 'Piano #should 10am')
  await add(page, 'Scales #should')
  const list = await todo(page)
  await list.getByRole('button', { name: /^Scales/ }).click()
  const panel = page.locator('.panel')
  await panel.locator('summary').click()
  await panel.getByLabel('Notes').fill('Slowly')
  await panel.getByPlaceholder('New checklist item').fill('C major')
  await page.keyboard.press('Enter')
  await panel.getByPlaceholder('Paste a link, then its name').fill('example.com Score')
  await page.keyboard.press('Enter')
  await expect(panel.getByRole('link', { name: 'Score' })).toHaveAttribute('href', 'https://example.com')
  await panel.getByRole('button', { name: 'Close' }).click()
  await list.getByRole('button', { name: 'Place Scales' }).click()
  await page.getByRole('checkbox', { name: 'Scales done' }).click()
  await page.getByRole('button', { name: 'Note where you left off' }).click()
  await page.getByLabel('Where did you leave off?').fill('Bar 3')
  await page.keyboard.press('Enter')
  if (phone()) await page.locator('.pull').click()
  await page.locator('.body', { hasText: 'Scales' }).click()
  await expect(panel.locator('.past-self')).toContainText('Bar 3')
  await expect(panel.getByText('C major')).toBeVisible()
})

test('a to-do is dragged onto the day', async ({ page }) => {
  await add(page, 'Draw #culture')
  const list = await todo(page)
  const row = list.getByRole('button', { name: /^Draw/ })
  const box = (await row.boundingBox())!
  const from = { x: box.x + 60, y: box.y + 20 }
  const line = (await page.locator('.timeline').boundingBox())!
  const to = { x: line.x + 150, y: 420 }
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
  await expect(label(page)).toHaveText('Draw')
  await expect(page.locator('.ghost')).toBeHidden()
  // A routine stays on its list after use.
  await expect(list.getByRole('region', { name: 'Planned' })).toContainText('Draw')
  await undo(page)
  await expect(page.locator('.block')).toHaveCount(0)
})

test('a day is saved as a template and applied to another', async ({ page }) => {
  await add(page, 'Walk 10am 1h')
  await page.getByRole('button', { name: 'Day options' }).click()
  await page.getByText('Templates and hours').click()
  await page.getByPlaceholder('Save this day as a template').fill('Rest day')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Next day' }).click()
  await page.getByRole('button', { name: 'Day options' }).click()
  await page.getByRole('button', { name: 'Rest day' }).click()
  await expect(page.locator('.body')).toHaveAccessibleName(/Walk, 10am to 11am/)
})

test('a semester pattern with separate weeks still works', async ({ page }) => {
  await page.goto('/#ordo')
  await page.getByPlaceholder(/Name a new pattern/).fill('Semester')
  await page.keyboard.press('Enter')
  const cycle = page.getByRole('region', { name: 'Semester' })
  await cycle.getByLabel('Repeats every').selectOption('2 weeks')
  await cycle.getByRole('button', { name: 'Week B' }).click()
  await cycle.getByRole('button', { name: 'Add to week B Tue' }).click()
  await page.getByLabel('Label').fill('Lap')
  await page.keyboard.press('Enter')
  // A line opens to be changed.
  await cycle.getByRole('button', { name: /^Lap/ }).click()
  await page.getByLabel('Label').fill('Lab')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(cycle.getByText('Lab')).toBeVisible()
  await go(page, 'Today')
  await expect(page.locator('.open').first()).toBeVisible()
  await expect(page.locator('.block')).toHaveCount(0)
  await page.goto('/#calendar/month')
  await expect(page.getByRole('button', { name: 'Tuesday 9 March: 1 block' })).toBeVisible()
})

test('a goal gathers hours from finished blocks, and is achieved', async ({ page }) => {
  await go(page, 'Goals')
  await page.getByPlaceholder('Name a new goal').fill('Piano piece')
  await page.keyboard.press('Enter')
  const panel = page.getByRole('region', { name: 'Goal', exact: true })
  await panel.getByLabel('Weekly target').selectOption('4h')
  await panel.getByPlaceholder('New to-do for this goal').fill('Practise')
  await page.keyboard.press('Enter')
  await panel.getByPlaceholder('New milestone').fill('Hands together')
  await page.keyboard.press('Enter')
  await panel.getByRole('button', { name: 'Close' }).click()
  // The goal shows its next step and milestone, and one press plans it.
  const goal = page.getByRole('article', { name: 'Piano piece' })
  await expect(goal).toContainText('Next milestone: Hands together 0 of 1')
  await goal.getByRole('button', { name: 'Place Practise' }).click()
  await expect(goal).toContainText('0h of 4h this week, 1h planned')
  await expect(goal).toContainText('Today, 9:30am')
  await go(page, 'Today')
  await page.locator('.block').getByRole('checkbox', { name: 'Practise done' }).click()
  await page.goto('/#census')
  await expect(page.getByRole('link', { name: /^Piano piece/ })).toContainText('1h of 4h')
  await go(page, 'Goals')
  await expect(goal).toContainText('1h of 4h this week')
  await goal.getByRole('button', { name: /^Piano piece/ }).click()
  await panel.getByRole('button', { name: 'Mark achieved' }).click()
  await expect(page.getByRole('region', { name: 'Achieved' })).toContainText('Piano piece1h across 1 day, 2 Mar 2027')
})

test('a plain repeating block counts towards a goal from its card', async ({ page }) => {
  await go(page, 'Goals')
  await page.getByPlaceholder('Name a new goal').fill('Run 10k')
  await page.keyboard.press('Enter')
  await page.locator('.panel').getByRole('button', { name: 'Close' }).click()
  await add(page, 'Jog today 11am 1h every day')
  await go(page, 'Today')
  await page.locator('.body').click()
  await page.locator('.panel').getByLabel('Goal').selectOption('Run 10k')
  await page.getByRole('button', { name: 'All from now' }).click()
  await go(page, 'Goals')
  // Tuesday to Sunday, each an hour.
  await expect(page.getByRole('article', { name: 'Run 10k' })).toContainText('0h this week, 6h planned')
})

test('a block can remind you, and a Must never does', async ({ page }) => {
  await add(page, 'Dentist 11am 30m')
  await page.locator('.body').click()
  const panel = page.locator('.panel')
  await expect(panel.getByLabel('Reminder').locator('option:checked')).toHaveText('No reminder')
  await panel.getByLabel('Reminder').selectOption('10 min before')
  await expect(panel.getByText('This device does not show notifications yet.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.body')).toHaveAccessibleName('Dentist, 11am to 11:30am, reminder on. Edit')
  await undo(page)
  await expect(page.locator('.body')).toHaveAccessibleName('Dentist, 11am to 11:30am. Edit')

  // Chosen while adding, and kept by every repeat.
  await page.keyboard.press('n')
  await page.getByLabel('What to add').fill('Class 2pm 1h every week')
  await page.locator('.panel').getByLabel('Reminder').selectOption('1 hour before')
  await page.getByRole('button', { name: 'Add', exact: true }).last().click()
  await page.goto('/#today')
  for (let i = 0; i < 7; i++) await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.locator('.body')).toHaveAccessibleName('Class, 2pm to 3pm, reminder on. Edit')

  await page.getByRole('navigation', { name: 'Day' }).getByRole('button', { name: 'Today' }).click()
  await add(page, 'Tax form #must')
  await add(page, 'Tax form 4pm')
  await page.locator('.body', { hasText: 'Tax form' }).click()
  await expect(panel.getByLabel('Repeat')).toBeVisible()
  await expect(panel.getByLabel('Reminder')).toBeHidden()
})

test('the review looks back, then plans the week ahead', async ({ page }) => {
  await add(page, 'Gym 10am 1h #must')
  await add(page, 'Tax form #must')
  await add(page, 'Essay thu')
  await add(page, 'Report #must')
  await page.goto('/#tasks')
  await page.getByRole('checkbox', { name: 'Report done' }).click()
  await expect(page.locator('.notice')).toContainText('Finished Report')
  // Sunday brings it up on Today.
  await page.clock.setSystemTime(new Date('2027-03-07T18:20:00+01:00'))
  await page.goto('/#today')
  await page.reload()
  const link = page.getByRole('link', { name: 'Review the week' })
  await expect(link).toBeInViewport({ ratio: 1 })
  await link.click()
  await expect(page.getByRole('region', { name: 'Musts done' })).toContainText('Report')
  const open = page.getByRole('region', { name: 'Still open' })
  await expect(open.getByRole('button', { name: /^Essay/ })).toContainText('Overdue')
  await open.getByRole('button', { name: 'Place Tax form' }).click()
  const ahead = page.getByRole('region', { name: 'The week ahead' })
  await expect(ahead.getByRole('button', { name: /^Mon 8/ })).toContainText('1h planned')
  await expect(open.getByRole('button', { name: 'Place Tax form' })).toBeHidden()
  // Something due goes in the next gap, not into next week.
  await open.getByRole('button', { name: 'Place Essay' }).click()
  await expect(page.locator('.notice')).toContainText('Added Essay: Today, 6:30pm')
  await ahead.getByRole('button', { name: /^Wed 10/ }).click()
  await expect(page.getByRole('region', { name: 'Wednesday 10 March' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Previous week' }).click()
  await expect(page.getByText('22 to 28 February')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Musts done' })).toContainText('None this week.')
})

test('the home screen shortcut opens quick add, and old addresses still lead somewhere', async ({ page }) => {
  await page.goto('/#add')
  await expect(page.getByLabel('What to add')).toBeFocused()
  await page.keyboard.press('Escape')
  await page.goto('/#annus')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('1 to 7 March')
})

test('nothing is wider than the screen', async ({ page }) => {
  for (const name of ['today', 'calendar', 'calendar/month', 'calendar/year', 'tasks', 'goals', 'patterns', 'review', 'settings']) {
    await page.goto(`/#${name}`)
    await page.waitForTimeout(150)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0)
  }
})

test('the side column stays clear of the bar at the end of the page', async ({ page }) => {
  test.skip(phone(), 'Phones have no side column')
  for (let i = 0; i < 20; i++) await add(page, `Thing ${i}`)
  for (const name of ['today', 'calendar']) {
    await page.goto(`/#${name}`)
    await expect(page.locator('aside').getByText('Thing 19', { exact: true })).toBeVisible()
    await page.evaluate(() => window.scrollTo(0, 99_999))
    await expect.poll(() => page.evaluate(() =>
      document.querySelector('aside')!.getBoundingClientRect().top - document.querySelector('.bar')!.getBoundingClientRect().bottom), name)
      .toBeGreaterThanOrEqual(0)
  }
})
