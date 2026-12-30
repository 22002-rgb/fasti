import { type DragEvent, useState } from 'react'
import { type Book, paceLine, paceOf, type Shelf, sorted, SORTS } from '../../shared/books'
import { shortDate } from '../../shared/time'
import { addBook, changeBook, deleteBook, finishBook, setOrder, setPage, setShelves, startBook, useBooks, useShelves } from '../data/books'
import { useApp } from '../ui/app'
import { AddLine, DeleteButton, Panel, SavedText, Segments } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { Notes } from '../ui/Notes'
import { Bar } from '../ui/Shell'
import { DayBox, NumberBox } from '../ui/typed'

const pages = (n: number) => `${n.toLocaleString('en-GB')} ${n === 1 ? 'page' : 'pages'}`
const sum = (books: Book[]) => books.reduce((n, b) => n + (b.pages ?? 0), 0)
const openBook = (id: string) => (location.hash = id ? `reading/${id}` : 'reading')

export function Reading({ view }: { view: string }) {
  const { now, run } = useApp()
  const books = useBooks()
  const shelves = useShelves()
  if (!books) return null
  const reading = books.filter((b) => b.shelf === 'now')
  const done = books.filter((b) => b.shelf === 'done').sort((a, b) => b.finishedOn!.localeCompare(a.finishedOn!))
  const year = now.date.slice(0, 4)
  const lately = done.filter((b) => b.finishedOn!.startsWith(year))
  const open = books.find((b) => b.id === view)
  const known = new Set(['now', 'done', ...shelves.map((s) => s.id)])
  return (
    <>
      <Bar title="Reading">
        {lately.length > 0 && <span className="span-label year-read">{lately.length} finished in {year}{sum(lately) > 0 && `, ${pages(sum(lately))}`}</span>}
      </Bar>
      <main className="page reading">
        <section aria-label="Reading now">
          <h2>Reading now</h2>
          <div className="books-now">
            {reading.map((b) => <Current key={b.id} book={b} />)}
            {!reading.length && <p className="key">Nothing on the go. Press Start on a book below.</p>}
          </div>
        </section>
        <div className="shelves">
          {shelves.map((s, i) => (
            <ShelfList key={s.id} shelf={s} shelves={shelves} books={books.filter((b) => b.shelf === s.id || (i === 0 && !known.has(b.shelf)))} all={books} />
          ))}
          <section className="new-shelf" aria-label="New shelf">
            <AddLine label="New shelf" onAdd={(name) => void run(setShelves([...shelves, { id: crypto.randomUUID(), name }], `Added ${name}`))} />
          </section>
        </div>
        {done.length > 0 && (
          <section className="gestae" aria-label="Finished">
            <h2>Finished</h2>
            <ul>
              {done.map((b) => (
                <li key={b.id}><button type="button" onClick={() => openBook(b.id)}><b>{b.title}</b>{b.author && <span>{b.author}</span>}<small>{shortDate(b.finishedOn!)} {b.finishedOn!.slice(0, 4)}</small></button></li>
              ))}
            </ul>
          </section>
        )}
      </main>
      {open && <BookCard key={open.id} book={open} shelves={shelves} onClose={() => openBook('')} />}
    </>
  )
}

/** A book being read: where it is, and what it takes to finish on time. */
function Current({ book: b }: { book: Book }) {
  const { now, run } = useApp()
  const pace = paceOf(b, now.date)
  const share = b.pages ? (b.page / b.pages) * 100 : 0
  // Where an even pace would be by now.
  const even = b.pages && pace?.ahead != null ? ((b.page - pace.ahead) / b.pages) * 100 : null
  return (
    <article className="book-now box" aria-label={b.title}>
      <button type="button" className="link" onClick={() => openBook(b.id)}><b>{b.title}</b>{b.author && <small>{b.author}</small>}</button>
      <div className="progress" role="img" aria-label={b.pages ? `${Math.round(share)}% read` : `Page ${b.page}`} data-late={(pace?.ahead ?? 0) < -1 ? '' : undefined}>
        <b style={{ width: `${share}%` }} />
        {even !== null && even > 0 && even < 100 && <i style={{ left: `${even}%` }} title="Where an even pace would be" />}
      </div>
      <div className="trio">
        <NumberBox label="On page" hint="the last page you read" most={b.pages ?? undefined} value={b.page} onChange={(page) => page !== null && void run(setPage(b, page, now.date))} />
        <NumberBox label="Of" hint="pages in the book" placeholder="Pages" optional value={b.pages} onChange={(n) => void run(changeBook(b, { pages: n || null }))} />
        <DayBox label="Finish by" optional placeholder="No date" value={b.finishBy} onChange={(finishBy) => void run(changeBook(b, { finishBy }))} />
      </div>
      <div className="card-foot">
        <p data-late={(pace?.ahead ?? 0) < -1 ? '' : undefined}>
          {pace?.perDay != null && pace.left > 0 && <b>{b.page >= pace.tonight! ? 'Done for today' : `Read to page ${pace.tonight} today`}</b>}
          {pace && <span>{[pace.perDay && pace.left > 0 ? `${pages(pace.perDay)} a day` : '', paceLine(pace)].filter(Boolean).join(' · ')}</span>}
          {!b.pages && <span>Add its pages to see your pace</span>}
        </p>
        <button type="button" onClick={() => void run(finishBook(b, now.date))}><Icon name="check" />Finished</button>
      </div>
    </article>
  )
}

/** Books to come, in whatever order they are dragged or sorted into. */
function ShelfList({ shelf, shelves, books, all }: { shelf: Shelf; shelves: Shelf[]; books: Book[]; all: Book[] }) {
  const { now, run } = useApp()
  const [over, setOver] = useState<number | null>(null)
  const at = (e: DragEvent<HTMLElement>) => {
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('li[draggable]')]
    const n = rows.findIndex((r) => e.clientY < r.getBoundingClientRect().top + r.offsetHeight / 2)
    return n < 0 ? rows.length : n
  }
  const drop = (id: string, place: number) => {
    const book = all.find((b) => b.id === id)
    if (!book) return
    const from = books.findIndex((b) => b.id === id)
    const ids = books.map((b) => b.id).filter((x) => x !== id)
    ids.splice(from >= 0 && from < place ? place - 1 : place, 0, id)
    void run(setOrder(shelf.id, ids, from >= 0 ? `Moved ${book.title}` : `Moved ${book.title} to ${shelf.name}`))
  }
  const rename = (name: string) => void run(setShelves(shelves.map((s) => (s.id === shelf.id ? { ...s, name } : s)), 'Renamed a shelf'))
  const total = sum(books)
  return (
    <section
      className="shelf" aria-label={shelf.name} data-over={over !== null ? '' : undefined}
      onDragOver={(e) => { e.preventDefault(); setOver(at(e)) }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(null)}
      onDrop={(e) => { e.preventDefault(); drop(e.dataTransfer.getData('text/plain'), at(e)); setOver(null) }}
    >
      <header>
        <SavedText label={`Name of ${shelf.name}`} hideLabel required value={shelf.name} onSave={rename} />
        {books.length > 1 ? (
          <select aria-label={`Sort ${shelf.name}`} value="" onChange={(e) => {
            const by = SORTS.find((s) => s.value === e.target.value)!
            void run(setOrder(shelf.id, sorted(books, by.value).map((b) => b.id), `Sorted ${shelf.name} by ${by.label.toLowerCase()}`))
          }}>
            <option value="" disabled>Sort</option>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        ) : !books.length && shelves.length > 1 && (
          <button type="button" className="icon-button" aria-label={`Remove ${shelf.name}`} title="Remove this shelf" onClick={() => void run(setShelves(shelves.filter((s) => s.id !== shelf.id), `Removed ${shelf.name}`))}><Icon name="trash" /></button>
        )}
      </header>
      {books.length > 0 && <p className="key">{books.length} {books.length === 1 ? 'book' : 'books'}{total > 0 && `, ${pages(total)}`}</p>}
      <ol>
        {books.map((b, i) => (
          <li
            key={b.id} draggable data-before={over === i ? '' : undefined} data-after={over === books.length && i === books.length - 1 ? '' : undefined}
            onDragStart={(e) => { e.dataTransfer.setData('text/plain', b.id); e.dataTransfer.effectAllowed = 'move' }}
          >
            <span aria-hidden="true">{i + 1}</span>
            <button
              type="button" className="link" title="Drag to reorder, or hold Alt and press the up or down arrow" onClick={() => openBook(b.id)}
              onKeyDown={(e) => {
                const step = e.altKey && (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0)
                if (!step || i + step < 0 || i + step >= books.length) return
                e.preventDefault()
                drop(b.id, step > 0 ? i + 2 : i - 1)
              }}
            >
              <b>{b.title}</b><small>{[b.author, b.pages && pages(b.pages)].filter(Boolean).join(' · ')}</small>
            </button>
            <button type="button" className="start" aria-label={`Start ${b.title}`} onClick={() => void run(startBook(b, now.date))}>Start</button>
          </li>
        ))}
      </ol>
      <AddLine label={`Add to ${shelf.name}`} placeholder="Title by Author 254p" onAdd={(text) => void run(addBook(text, shelf.id, now.date))} />
    </section>
  )
}

function BookCard({ book: b, shelves, onClose }: { book: Book; shelves: Shelf[]; onClose: () => void }) {
  const { run, now } = useApp()
  const save = (fields: Partial<Book>) => void run(changeBook(b, fields))
  const to = (shelf: string) => {
    if (shelf === b.shelf) return
    if (shelf === 'now') return void run(startBook(b, now.date))
    if (shelf === 'done') return void run(finishBook(b, now.date))
    save({ shelf, finishedOn: null, order: 1e6 })
  }
  return (
    <Panel title={b.title} onClose={onClose} centred bare>
      <div className="form book-card">
        <div className="card-title"><SavedText label="Title" hideLabel required value={b.title} onSave={(title) => save({ title })} /></div>
        <div className="pair">
          <SavedText label="Author" value={b.author} onSave={(author) => save({ author })} />
          <NumberBox label="Pages" hint="pages in the book" placeholder="Unknown" optional value={b.pages} onChange={(n) => save({ pages: n || null })} />
        </div>
        <div className="pad"><Notes label="Notes on the book" placeholder="Notes, quotes, why you want to read it" value={b.notes} onSave={(notes) => save({ notes })} /></div>
        <Segments
          label="Where" value={b.shelf} onChange={to}
          options={[{ value: 'now', label: 'Reading now' }, ...shelves.map((s) => ({ value: s.id, label: s.name })), { value: 'done', label: 'Finished' }]}
        />
        <div className="card-foot">
          <span />
          <DeleteButton what="book" onDelete={() => { onClose(); void run(deleteBook(b)) }} />
        </div>
      </div>
    </Panel>
  )
}
