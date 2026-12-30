import type { Block, Pref } from './records'
import { readLength } from './parse'
import { addDays, daysBetween, formatLength, shortDate } from './time'

/** One book on the reading list, measured in time. Kept as the pref "book|id", which is also what its blocks name. */
export interface Book {
  id: string
  title: string
  author: string
  /** How many minutes it should take, as far as is known. */
  length: number | null
  /** 'now', 'done', or the shelf it waits on. */
  shelf: string
  order: number
  startedOn: string | null
  finishBy: string | null
  finishedOn: string | null
  /** Minutes read outside of blocks, by day. Those from before it was started are under ''. */
  time: Record<string, number>
  notes: string
  addedOn: string
}
/** A book with everything read of it, whether in a block or not. */
export interface Reading extends Book {
  read: Record<string, number>
}
export interface Shelf { id: string; name: string }
export const BOOK = 'book|'
export const SHELVES = 'shelves'
export const FIRST_SHELVES: Shelf[] = [{ id: 'next', name: 'Up next' }, { id: 'later', name: 'Later' }]

/** Books were once counted in pages. Forty an hour is a fair first guess, to be typed over. */
const PER_PAGE = 60 / 40
type Old = Omit<Book, 'length' | 'time'> & Partial<Pick<Book, 'length' | 'time'>> & { pages?: number | null; page?: number; log?: unknown }
export function bookOf(p: Pref): Book {
  const { pages, page = 0, log: _, ...b } = p.value as Old
  const id = p.id.slice(BOOK.length)
  if (b.time) return { ...b, id, time: b.time, length: b.length ?? null }
  const about = (n: number, to: number) => Math.round((n * PER_PAGE) / to) * to
  const length = pages ? Math.max(15, about(pages, 15)) : null
  const read = Math.min(about(page, 5), length ?? Infinity)
  return { ...b, id, length, time: read ? { '': read } : {} }
}
const byOrder = (a: Book, b: Book) => a.order - b.order || (a.id < b.id ? -1 : 1)
export const booksOf = (prefs: Pref[]): Book[] =>
  prefs.filter((p) => p.id.startsWith(BOOK) && p.deletedAt === null).map(bookOf).sort(byOrder)

/** Adds the time spent in finished blocks to what was noted by hand. */
export function withBlocks(books: Book[], blocks: Block[]): Reading[] {
  const mine = blocks.filter((b) => b.done && b.deletedAt === null && b.activityId?.startsWith(BOOK))
  return books.map((b) => {
    const read = { ...b.time }
    for (const x of mine) if (x.activityId === BOOK + b.id) read[x.date] = (read[x.date] ?? 0) + x.lengthMin
    return { ...b, read }
  })
}
const sum = (read: Record<string, number>, keep: (d: string) => boolean = () => true) =>
  Object.entries(read).reduce((n, [d, m]) => n + (keep(d) ? m : 0), 0)
export const totalRead = (b: Reading) => sum(b.read)
export const readBetween = (books: Reading[], from: string, to: string) => books.reduce((n, b) => n + sum(b.read, (d) => from <= d && d <= to), 0)

/** "Meditations by Marcus Aurelius 6h" */
export function readBook(text: string): { title: string; author: string; length: number | null } {
  let rest = text.trim()
  const t = /[\s,(]+((?:\d+(?:[.,]\d+)?\s*h(?:rs?|ours?)?)(?:\s*\d{1,2}\s*(?:m(?:ins?)?)?)?|\d+\s*m(?:ins?|inutes?)?)\)?$/i.exec(rest)
  const length = (t && readLength(t[1], MOST)) || null
  if (t && length) rest = rest.slice(0, t.index)
  const by = /^(.+?)[\s,]+by\s+(.+)$/i.exec(rest)
  return by ? { title: by[1].trim(), author: by[2].trim(), length } : { title: rest.trim(), author: '', length }
}
/** The longest a book may be thought to take. */
export const MOST = 300 * 60

export interface Pace {
  total: number
  /** What is left of the estimate, or null without one. */
  left: number | null
  /** Minutes read on the day. */
  today: number
  /** Minutes the day should have to finish in time. It holds still while the day is read. */
  share: number | null
  /** Minutes ahead of an even pace, or behind it when negative. */
  ahead: number | null
  /** The day it would be finished at the speed of the last two weeks. */
  likely: string | null
}
const FIVE = 5
/** Where a book stands on a day against the day it should be finished. */
export function paceOf(b: Reading, date: string): Pace {
  const total = totalRead(b)
  const today = b.read[date] ?? 0
  const none = { total, today, left: null, share: null, ahead: null, likely: null }
  if (!b.length) return none
  const left = Math.max(0, b.length - total)
  const start = b.startedOn ?? date
  let share: number | null = null
  let ahead: number | null = null
  if (b.finishBy) {
    const before = sum(b.read, (d) => d < date)
    const days = Math.max(1, daysBetween(date, b.finishBy) + 1)
    share = Math.ceil(Math.max(0, b.length - before) / days / FIVE) * FIVE
    const span = Math.max(1, daysBetween(start, b.finishBy) + 1)
    const gone = Math.min(span, Math.max(0, daysBetween(start, date)))
    const first = b.read[''] ?? 0
    ahead = Math.round((total - (first + ((b.length - first) * gone) / span)) / FIVE) * FIVE
  }
  const from = start > addDays(date, -14) ? start : addDays(date, -14)
  const speed = sum(b.read, (d) => d >= from) / (daysBetween(from, date) + 1)
  return { total, today, left, share, ahead, likely: left && speed > 0 ? addDays(date, Math.ceil(left / speed)) : null }
}

export const paceLine = (p: Pace) =>
  p.left === null ? 'Say about how long it takes to see your pace'
    : p.left === 0 ? 'Past your estimate'
    : p.ahead === null ? (p.likely ? `At this pace, finished ${shortDate(p.likely)}` : '')
    : p.ahead < 0 ? `${formatLength(-p.ahead)} behind` : p.ahead > 0 ? `${formatLength(p.ahead)} ahead` : 'On pace'

export interface Due { id: string; title: string; share: number; read: number }
/** What to read on a day, one line for each book that has a day to be finished by. */
export const readingOn = (books: Reading[], date: string): Due[] =>
  books.filter((b) => b.shelf === 'now' && (b.startedOn ?? '') <= date).flatMap((b) => {
    const { share, today } = paceOf(b, date)
    return share ? [{ id: BOOK + b.id, title: b.title, share, read: today }] : []
  })

/** What a book has taken on average, once a few are finished. */
export function usualLength(books: Reading[]): number | null {
  const took = books.filter((b) => b.shelf === 'done').map(totalRead).filter((n) => n > 0)
  return took.length ? Math.round(took.reduce((a, b) => a + b, 0) / took.length / 15) * 15 || 15 : null
}

export type Sort = 'title' | 'author' | 'short' | 'long' | 'added'
export const SORTS: { value: Sort; label: string }[] = [
  { value: 'title', label: 'Title' }, { value: 'author', label: 'Author' }, { value: 'short', label: 'Shortest' },
  { value: 'long', label: 'Longest' }, { value: 'added', label: 'Newest' },
]
const surname = (b: Book) => b.author.split(/\s+/).at(-1) || '\uffff'
/** One press puts a shelf in order. After that it can still be moved about by hand. */
export function sorted<B extends Book>(books: B[], by: Sort): B[] {
  const plain = (b: Book) => b.title.replace(/^(the|a|an)\s+/i, '')
  const rank = {
    title: (a: Book, b: Book) => plain(a).localeCompare(plain(b)),
    author: (a: Book, b: Book) => surname(a).localeCompare(surname(b)) || plain(a).localeCompare(plain(b)),
    short: (a: Book, b: Book) => (a.length ?? 1e6) - (b.length ?? 1e6),
    long: (a: Book, b: Book) => (b.length ?? 0) - (a.length ?? 0),
    added: (a: Book, b: Book) => b.addedOn.localeCompare(a.addedOn),
  }[by]
  return [...books].sort(rank)
}
