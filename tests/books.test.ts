import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { bookOf, booksOf, paceLine, paceOf, readBook, type Reading, readingOn, sorted, usualLength, withBlocks } from '../shared/books'
import type { Block, Pref } from '../shared/records'
import { addBlock } from '../src/data/blocks'
import { addBook, addTime, bookBlocks, changeBook, setRead, setTotal, startBook } from '../src/data/books'
import { db } from '../src/data/db'
import { blocksOn, undo } from '../src/data/store'
import { isHtml, notesHtml, notesText } from '../shared/notes'

const book = (more: Partial<Reading> = {}): Reading => ({
  id: 'b', title: 'Book', author: '', length: 600, shelf: 'now', order: 1, startedOn: '2027-03-01', finishBy: '2027-03-30',
  finishedOn: null, time: {}, read: {}, notes: '', addedOn: '2027-01-01', ...more,
})
const saved = (value: unknown) => ({ id: 'book|b', value, updatedAt: 1, deletedAt: null }) as Pref
describe('books', () => {
  it('are read from one line', () => {
    expect(readBook('Meditations by Marcus Aurelius 6h')).toEqual({ title: 'Meditations', author: 'Marcus Aurelius', length: 360 })
    expect(readBook('War and Peace by Leo Tolstoy, 32.5 hours')).toEqual({ title: 'War and Peace', author: 'Leo Tolstoy', length: 1950 })
    expect(readBook('1984')).toEqual({ title: '1984', author: '', length: null })
    expect(readBook('Fahrenheit 451')).toEqual({ title: 'Fahrenheit 451', author: '', length: null })
    expect(readBook('SPQR (14h 30m)')).toEqual({ title: 'SPQR', author: '', length: 870 })
  })
  it('say what a day takes, and hold still while today is read', () => {
    expect(paceOf(book(), '2027-03-01')).toMatchObject({ share: 20, ahead: 0, left: 600 })
    const behind = book({ read: { '2027-03-05': 100 } })
    expect(paceOf(behind, '2027-03-11')).toMatchObject({ share: 25, ahead: -100, today: 0 })
    expect(paceLine(paceOf(behind, '2027-03-11'))).toBe('1h 40m behind')
    expect(paceOf({ ...behind, read: { ...behind.read, '2027-03-11': 25 } }, '2027-03-11')).toMatchObject({ share: 25, today: 25 })
    expect(paceOf(book({ finishBy: '2027-03-01', read: { '2027-03-02': 200 } }), '2027-03-20')).toMatchObject({ share: 400 })
  })
  it('count from where they were started, and need an estimate to have a pace', () => {
    expect(paceOf(book({ read: { '': 300 } }), '2027-03-01')).toMatchObject({ share: 10, ahead: 0 })
    expect(paceOf(book({ length: null, read: { '2027-03-01': 40 } }), '2027-03-01')).toMatchObject({ total: 40, share: null, left: null })
    expect(paceLine(paceOf(book({ finishBy: null, read: { '2027-03-10': 200 } }), '2027-03-10'))).toBe('At this pace, finished 30 Mar')
    expect(paceLine(paceOf(book({ read: { '': 700 } }), '2027-03-01'))).toBe('Past your estimate')
  })
  it('gather the time of finished blocks, and show what is usual', () => {
    const block = (date: string, done: boolean) => ({ id: date, updatedAt: 1, deletedAt: null, date, startMin: 600, lengthMin: 45, activityId: 'book|b', done }) as Block
    const [b] = withBlocks([book({ time: { '2027-03-02': 10 } })], [block('2027-03-02', true), block('2027-03-03', true), block('2027-03-04', false)])
    expect(b.read).toEqual({ '2027-03-02': 55, '2027-03-03': 45 })
    expect(readingOn([b], '2027-03-02')).toEqual([{ id: 'book|b', title: 'Book', share: 25, read: 55 }])
    expect(readingOn([{ ...b, finishBy: null }, { ...b, shelf: 'next' }], '2027-03-02')).toEqual([])
    expect(usualLength([book({ shelf: 'done', read: { a: 400 } }), book({ shelf: 'done', read: { a: 560 } }), b])).toBe(480)
    expect(usualLength([b])).toBe(null)
  })
  it('turn pages saved before into time, once', () => {
    const old = bookOf(saved({ title: 'Old', pages: 254, page: 120, log: { '': 0, '2027-03-02': 120 }, shelf: 'now', order: 1 }))
    expect(old).toEqual({ id: 'b', title: 'Old', shelf: 'now', order: 1, length: 375, time: { '': 180 } })
    expect(bookOf(saved({ ...old, length: 90 }))).toMatchObject({ length: 90, time: { '': 180 } })
    expect(bookOf(saved({ title: 'Old', pages: null, page: 0 }))).toMatchObject({ length: null, time: {} })
  })
  it('sort by surname, by title without its article, and by length', () => {
    const all = [book({ id: '1', title: 'The Zebra', author: 'Ann Lee', length: null }), book({ id: '2', title: 'Apple', author: 'Zoe Bell', length: 400 }), book({ id: '3', title: 'Moss', length: 100 })]
    const order = (by: Parameters<typeof sorted>[1]) => sorted(all, by).map((b) => b.id).join('')
    expect([order('title'), order('author'), order('short'), order('long')]).toEqual(['231', '213', '321', '231'])
  })
})

describe('reading', () => {
  const TODAY = '2027-03-01'
  beforeEach(() => Promise.all([db.blocks, db.prefs, db.templates, db.cycles].map((t) => t.clear())))
  const now = async () => withBlocks(booksOf(await db.prefs.toArray()), await bookBlocks())[0]
  it('is ticked for its share, finishing a block planned for it', async () => {
    await addBook('Meditations by Marcus Aurelius 6h', 'next', TODAY)
    await startBook(await now(), TODAY)
    await changeBook(await now(), { finishBy: '2027-03-10' })
    const id = `book|${(await now()).id}`
    expect(readingOn([await now()], TODAY)[0]).toMatchObject({ share: 40, read: 0 })
    await setRead(id, 'Meditations', TODAY, true)
    expect((await now()).read).toEqual({ [TODAY]: 40 })
    await setRead(id, 'Meditations', TODAY, false)
    expect((await now()).read).toEqual({})
    await addBlock({ date: TODAY, startMin: 600, lengthMin: 15, label: 'Meditations', activityId: id, done: false })
    const step = await setRead(id, 'Meditations', TODAY, true)
    expect([(await now()).read, (await now()).time, (await blocksOn(TODAY))[0].done]).toEqual([{ [TODAY]: 40 }, { [TODAY]: 25 }, true])
    await undo(step!)
    expect([(await now()).read, (await blocksOn(TODAY))[0].done]).toEqual([{}, false])
  })
  it('takes a total typed in, as today or as what came before', async () => {
    await addBook('SPQR', 'next', TODAY)
    await startBook(await now(), TODAY)
    await setTotal(await now(), 120, TODAY)
    expect((await now()).time).toEqual({ '': 120 })
    await addTime(await now(), 30, '2027-03-02')
    await setTotal(await now(), 200, '2027-03-02')
    expect((await now()).time).toEqual({ '': 120, '2027-03-02': 80 })
    await setTotal(await now(), 60, '2027-03-03')
    expect((await now()).time).toEqual({ '': 60 })
  })
})

describe('notes', () => {
  it('turn older plain text into the same page, bullets and links included', () => {
    expect(notesHtml('Plan\n- one\n- two <b>\n1. first\nsee imslp.org/x.')).toBe(
      '<p>Plan</p><ul><li><p>one</p></li><li><p>two &lt;b&gt;</p></li></ul><ol><li><p>first</p></li></ol><p>see <a href="https://imslp.org/x">imslp.org/x</a>.</p>')
    expect(notesHtml('')).toBe('')
  })
  it('leave written pages alone, and give their words for searching', () => {
    const page = '<p>Bread &amp; <strong>butter</strong></p><ul><li><p>milk</p></li></ul>'
    expect(notesHtml(page)).toBe(page)
    expect(notesText(page)).toBe('Bread & butter milk')
    expect([isHtml('<3 this'), isHtml('a <p> b')]).toEqual([false, false])
  })
})
