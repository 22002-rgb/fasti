import type { Range } from '../../shared/layout'
import { DAILY_PREF, DAILY_TIME, REMIND_PREF } from '../../shared/schedule'
import { db } from './db'
import { change } from './store'

export const DEFAULT_HOURS: Range = { from: 6 * 60, to: 23 * 60 }

export async function pref<T>(id: string, otherwise: T): Promise<T> {
  const saved = await db.prefs.get(id)
  return saved && saved.deletedAt === null ? (saved.value as T) : otherwise
}

export const getHours = () => pref('hours', DEFAULT_HOURS)
export const setHours = (value: Range) =>
  change('Changed the hours shown', null, (tx) => tx.put('prefs', 'hours', { value }))

/** Minutes before every block to remind you, unless the block says otherwise. Null is off. */
export const getUsualReminder = () => pref<number | null>(REMIND_PREF, null)
export const setUsualReminder = (value: number | null) =>
  change('Changed the usual reminder', null, (tx) => tx.put('prefs', REMIND_PREF, { value }))

/** When to say what must still be done today. Null is never. */
export const getDailyTime = () => pref<number | null>(DAILY_PREF, DAILY_TIME)
export const setDailyTime = (value: number | null) =>
  change('Changed the daily check-in', null, (tx) => tx.put('prefs', DAILY_PREF, { value }))
