import type { Range } from '../../shared/layout'
import type { DayNote } from '../../shared/records'
import { REMIND_PREF } from '../../shared/schedule'
import { dayLabel } from '../../shared/time'
import { db } from './db'
import { change } from './store'

export const DEFAULT_HOURS: Range = { from: 6 * 60, to: 23 * 60 }

async function pref<T>(id: string, otherwise: T): Promise<T> {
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

export const NO_NOTE: DayNote = { aim: '', won: '', closed: false }
const noteId = (date: string) => `day|${date}`
export const getDayNote = (date: string) => pref(noteId(date), NO_NOTE)
export const setDayNote = (date: string, fields: Partial<DayNote>, today: string) =>
  change(
    fields.closed ? `Closed ${dayLabel(date, today)}` : `Wrote about ${dayLabel(date, today)}`, null,
    async (tx) => tx.put('prefs', noteId(date), { value: { ...(await getDayNote(date)), ...fields } }),
  )
/** What was written about each day from one date to another. */
export async function dayNotes(from: string, to: string): Promise<Map<string, DayNote>> {
  const rows = await db.prefs.where('id').between(noteId(from), noteId(to), true, true).toArray()
  return new Map(rows.filter((r) => r.deletedAt === null).map((r) => [r.id.slice(4), r.value as DayNote]))
}
