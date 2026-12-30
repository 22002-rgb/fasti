import { addDays, daysBetween, shortDate } from './time'

/** One book on the reading list. Kept as the pref "book|id". */
export interface Book {
  id: string
  title: string
  author: string
  pages: number | null
  /** The last page read. */
  page: number
  /** 'now', 'done', or the shelf it waits on. */
  shelf: string
  order: number
  startedOn: string | null
  finishBy: string | null
  finishedOn: string | null
  /** The page reached on each day something was read. */
  log: Record<string, number>
  notes: string
  addedOn: string
}
export interface Shelf { id: string; name: string }
export const BOOK = 'book|'
export const SHELVES = 'shelves'
export const FIRST_SHELVES: Shelf[] = [{ id: 'next', name: 'Up next' }, { id: 'later', name: 'Later' }]

/** "Meditations by Marcus Aurelius 254p" */
export function readBook(text: string): { title: string; author: string; pages: number | null } {
  let rest = text.trim()
  let pages: number | null = null
  const p = /[\s,(]+(\d{1,5})\s*(?:p|pp|pages?)\.?\)?$/i.exec(rest)
  if (p && Number(p[1])) {
    pages = Number(p[1])
    rest = rest.slice(0, p.index)
  }
  const by = /^(.+?)[\s,]+by\s+(.+)$/i.exec(rest)
  return by ? { title: by[1].trim(), author: by[2].trim(), pages } : { title: rest.trim(), author: '', pages }
}

export interface Pace {
  left: number
  /** Pages a day still needed to finish in time, counting today. */
  perDay: number | null
  /** Pages ahead of an even pace, or behind it when negative. */
  ahead: number | null
  /** The page to reach by tonight. */
  tonight: number | null
  /** The day it would be finished at the speed of the last two weeks. */
  likely: string | null
}
/** Where a book stands against the day it should be finished. */
export function paceOf(b: Book, today: string): Pace | null {
  if (!b.pages) return null
  const left = Math.max(0, b.pages - b.page)
  const start = b.startedOn ?? today
  // What was read before today, as today's own share is what is being decided.
  const before = Object.entries(b.log).filter(([d]) => d < today).sort(([a], [c]) => (a < c ? 1 : -1))[0]?.[1] ?? firstPage(b)
  let perDay: number | null = null
  let ahead: number | null = null
  let tonight: number | null = null
  if (b.finishBy) {
    const days = Math.max(1, daysBetween(today, b.finishBy) + 1)
    const span = Math.max(1, daysBetween(start, b.finishBy) + 1)
    const gone = Math.min(span, Math.max(0, daysBetween(start, today)))
    perDay = Math.ceil((b.pages - before) / days)
    tonight = Math.min(b.pages, before + Math.max(0, perDay))
    ahead = Math.round(b.page - (firstPage(b) + ((b.pages - firstPage(b)) * gone) / span))
  }
  const from = start > addDays(today, -14) ? start : addDays(today, -14)
  const then = Object.entries(b.log).filter(([d]) => d < from).sort(([a], [c]) => (a < c ? 1 : -1))[0]?.[1] ?? firstPage(b)
  const speed = (b.page - then) / (daysBetween(from, today) + 1)
  return { left, perDay, ahead, tonight, likely: left && speed > 0 ? addDays(today, Math.ceil(left / speed)) : null }
}
/** The page it was at when started, kept in the log under an empty day. */
const firstPage = (b: Book) => b.log[''] ?? 0

export const paceLine = (p: Pace) =>
  p.left === 0 ? 'All read'
    : p.ahead === null ? (p.likely ? `At this pace, finished ${shortDate(p.likely)}` : '')
    : p.ahead < -1 ? `${-p.ahead} pages behind` : p.ahead > 1 ? `${p.ahead} pages ahead` : 'On pace'

export type Sort = 'title' | 'author' | 'short' | 'long' | 'added'
export const SORTS: { value: Sort; label: string }[] = [
  { value: 'title', label: 'Title' }, { value: 'author', label: 'Author' }, { value: 'short', label: 'Shortest' },
  { value: 'long', label: 'Longest' }, { value: 'added', label: 'Newest' },
]
const surname = (b: Book) => b.author.split(/\s+/).at(-1) || '\uffff'
/** One press puts a shelf in order. After that it can still be moved about by hand. */
export function sorted(books: Book[], by: Sort): Book[] {
  const plain = (b: Book) => b.title.replace(/^(the|a|an)\s+/i, '')
  const rank = {
    title: (a: Book, b: Book) => plain(a).localeCompare(plain(b)),
    author: (a: Book, b: Book) => surname(a).localeCompare(surname(b)) || plain(a).localeCompare(plain(b)),
    short: (a: Book, b: Book) => (a.pages ?? 1e6) - (b.pages ?? 1e6),
    long: (a: Book, b: Book) => (b.pages ?? 0) - (a.pages ?? 0),
    added: (a: Book, b: Book) => b.addedOn.localeCompare(a.addedOn),
  }[by]
  return [...books].sort(rank)
}
