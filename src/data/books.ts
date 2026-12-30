import { BOOK, type Book, FIRST_SHELVES, readBook, type Shelf, SHELVES } from '../../shared/books'
import { useRows } from '../ui/app'
import { db } from './db'
import { change, type Tx } from './store'

export const useBooks = (): Book[] | undefined =>
  useRows('prefs')?.filter((p) => p.id.startsWith(BOOK)).map((p) => ({ ...(p.value as Book), id: p.id.slice(BOOK.length) }))
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))
export const useShelves = (): Shelf[] => (useRows('prefs')?.find((p) => p.id === SHELVES)?.value as Shelf[] | undefined) ?? FIRST_SHELVES

const read = async (id: string) => {
  const row = await db.prefs.get(BOOK + id)
  return row && row.deletedAt === null ? (row.value as Book) : undefined
}
const save = (tx: Tx, b: Book) => tx.put('prefs', BOOK + b.id, { value: b })
const all = async () => (await db.prefs.where('id').startsWith(BOOK).filter((p) => p.deletedAt === null).toArray()).map((p) => p.value as Book)
const lastOn = async (shelf: string) => Math.max(0, ...(await all()).filter((b) => b.shelf === shelf).map((b) => b.order))

export const addBook = (text: string, shelf: string, today: string) => {
  const typed = readBook(text)
  return change(`Added ${typed.title}`, null, async (tx) => save(tx, {
    id: crypto.randomUUID(), ...typed, page: 0, shelf, order: (await lastOn(shelf)) + 1,
    startedOn: null, finishBy: null, finishedOn: null, log: {}, notes: '', addedOn: today,
  }))
}
/** Starts from the book as saved, so two quick changes never undo each other. */
const edit = (book: Book, message: string, work: (b: Book) => Partial<Book> | Promise<Partial<Book>>) =>
  change(message, null, async (tx) => {
    const now = await read(book.id)
    if (now) await save(tx, { ...now, ...(await work(now)) })
  })
export const changeBook = (book: Book, fields: Partial<Book>) => edit(book, `Changed ${fields.title ?? book.title}`, () => fields)

export const startBook = (book: Book, today: string) =>
  edit(book, `Started ${book.title}`, async (b) => ({
    shelf: 'now', order: (await lastOn('now')) + 1, finishedOn: null,
    startedOn: b.startedOn ?? today, log: b.startedOn ? b.log : { '': b.page },
  }))
export const finishBook = (book: Book, today: string) =>
  edit(book, `Finished ${book.title}`, (b) => ({
    shelf: 'done', finishedOn: today, startedOn: b.startedOn ?? today, page: b.pages ?? b.page, log: { ...b.log, [today]: b.pages ?? b.page },
  }))
export const setPage = (book: Book, page: number, today: string) =>
  edit(book, `${book.title}: page ${page}`, (b) => ({ page, log: { ...b.log, [today]: page } }))
export const deleteBook = (book: Book) => change(`Deleted ${book.title}`, null, (tx) => tx.remove('prefs', BOOK + book.id))

/** Puts a shelf in the order given. A book from elsewhere moves onto it. */
export const setOrder = (shelf: string, ids: string[], message: string) =>
  change(message, null, async (tx) => {
    for (const [i, id] of ids.entries()) {
      const b = await read(id)
      if (b && (b.order !== i + 1 || b.shelf !== shelf)) await save(tx, { ...b, shelf, order: i + 1 })
    }
  })
export const setShelves = (shelves: Shelf[], message: string) => change(message, null, (tx) => tx.put('prefs', SHELVES, { value: shelves }))
