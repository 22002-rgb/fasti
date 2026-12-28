import type { Range } from '../../shared/layout'
import { db } from './db'
import { change } from './store'

export const DEFAULT_HOURS: Range = { from: 6 * 60, to: 23 * 60 }

export async function getHours(): Promise<Range> {
  const saved = await db.prefs.get('hours')
  return saved && saved.deletedAt === null ? (saved.value as Range) : DEFAULT_HOURS
}
export const setHours = (value: Range) =>
  change('Changed the hours shown', null, (tx) => tx.put('prefs', 'hours', { value }))
