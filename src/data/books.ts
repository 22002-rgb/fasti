import {
  BOOK, type Book, bookOf, booksOf, type Reading, readBook, readingOn, type Shelf, SHELVES, totalRead, withBlocks,
} from '../../shared/books'
import { patchBlock } from './blocks'
import { db } from './db'
import { blocksOn, change, type Tx } from './store'

export const bookBlocks = () => db.blocks.filter((b) => b.deletedAt === null && !!b.activityId?.startsWith(BOOK)).toArray()

const read = async (id: string) => {
  const row = await db.prefs.get(BOOK + id)
  return row && row.deletedAt === null ? bookOf(row) : undefined
}
const save = (tx: Tx, b: Book) => tx.put('prefs', BOOK + b.id, { value: b })
const lastOn = async (shelf: string) => Math.max(0, ...booksOf(await db.prefs.toArray()).filter((b) => b.shelf === shelf).map((b) => b.order))

export const addBook = (text: string, shelf: string, today: string) => {
  const typed = readBook(text)
  return change(`Added ${typed.title}`, null, async (tx) => save(tx, {
    id: crypto.randomUUID(), ...typed, shelf, order: (await lastOn(shelf)) + 1,
    startedOn: null, finishBy: null, finishedOn: null, time: {}, notes: '', addedOn: today,
  }))
}
/** Starts from the book as saved, so two quick changes never undo each other. */
const edit = (id: string, message: string, work: (b: Book, tx: Tx) => Partial<Book> | Promise<Partial<Book>>) =>
  change(message, null, async (tx) => {
    const now = await read(id)
    if (!now) return
    const { id: _, ...fields } = await work(now, tx)
    await save(tx, { ...now, ...fields })
  })
export const changeBook = (book: Book, fields: Partial<Book>) =>
  edit(book.id, `Changed ${fields.title ?? book.title}`, async (_, tx) => {
    // What is planned for it takes the new name.
    if (fields.title) for (const b of await bookBlocks()) if (b.activityId === BOOK + book.id && !b.done) await tx.patch('blocks', b.id, { label: fields.title })
    return fields
  })

export const startBook = (book: Book, today: string) =>
  edit(book.id, `Started ${book.title}`, async (b) => ({
    shelf: 'now', order: (await lastOn('now')) + 1, finishedOn: null, startedOn: b.startedOn ?? today,
  }))
export const finishBook = (book: Book, today: string) =>
  edit(book.id, `Finished ${book.title}`, (b) => ({ shelf: 'done', finishedOn: today, startedOn: b.startedOn ?? today }))
export const deleteBook = (book: Book) => change(`Deleted ${book.title}`, null, (tx) => tx.remove('prefs', BOOK + book.id))

const cleaned = (time: Record<string, number>) => Object.fromEntries(Object.entries(time).filter(([, m]) => m > 0))
export const addTime = (book: Book, minutes: number, today: string) =>
  edit(book.id, `Read ${minutes}m of ${book.title}`, (b) => ({ time: { ...b.time, [today]: (b.time[today] ?? 0) + minutes } }))
/** A total typed in. On the day a book is started, or when it goes down, it is what came before. */
export const setTotal = (book: Reading, total: number, today: string) =>
  edit(book.id, `Changed the time read of ${book.title}`, (b) => {
    const inBlocks = totalRead(book) - totalRead({ ...book, read: book.time })
    const others = totalRead(book) - (b.time[today] ?? 0)
    if (total >= others && b.startedOn !== today) return { time: cleaned({ ...b.time, [today]: total - others }) }
    return { time: cleaned({ '': total - inBlocks }) }
  })

/** Ticks today's reading. A block planned for it is finished with it, and the rest is noted. */
export const setRead = (id: string, title: string, date: string, done: boolean) =>
  change(`${done ? 'Read' : 'Cleared'} ${title}`, date, async (tx) => {
    const mine = (await blocksOn(date)).filter((b) => b.activityId === id)
    for (const b of mine) if (b.done !== done) await patchBlock(tx, b, { done })
    const book = await read(id.slice(BOOK.length))
    if (!book) return
    const time = { ...book.time, [date]: done ? book.time[date] ?? 0 : 0 }
    if (done) {
      const [due] = readingOn(withBlocks([book], [...(await bookBlocks()).filter((b) => b.date !== date), ...mine.map((b) => ({ ...b, done }))]), date)
      if (due && due.share > due.read) time[date] += due.share - due.read
    }
    await save(tx, { ...book, time: cleaned(time) })
  })

/** Puts a shelf in the order given. A book from elsewhere moves onto it. */
export const setOrder = (shelf: string, ids: string[], message: string) =>
  change(message, null, async (tx) => {
    for (const [i, id] of ids.entries()) {
      const b = await read(id)
      if (b && (b.order !== i + 1 || b.shelf !== shelf)) await save(tx, { ...b, shelf, order: i + 1 })
    }
  })
export const setShelves = (shelves: Shelf[], message: string) => change(message, null, (tx) => tx.put('prefs', SHELVES, { value: shelves }))
