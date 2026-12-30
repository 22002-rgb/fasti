import { describe, expect, it } from 'vitest'
import { type Book, paceLine, paceOf, readBook, sorted } from '../shared/books'
import { isHtml, notesHtml, notesText } from '../shared/notes'

const book = (more: Partial<Book> = {}): Book => ({
  id: 'b', title: 'Book', author: '', pages: 300, page: 0, shelf: 'now', order: 1, startedOn: '2027-03-01', finishBy: '2027-03-30',
  finishedOn: null, log: { '': 0 }, notes: '', addedOn: '2027-01-01', ...more,
})
describe('books', () => {
  it('are read from one line', () => {
    expect(readBook('Meditations by Marcus Aurelius 254p')).toEqual({ title: 'Meditations', author: 'Marcus Aurelius', pages: 254 })
    expect(readBook('Stand by Me by Ben King, 90 pages')).toEqual({ title: 'Stand', author: 'Me by Ben King', pages: 90 })
    expect(readBook('1984')).toEqual({ title: '1984', author: '', pages: null })
    expect(readBook('SPQR (608 pages)')).toEqual({ title: 'SPQR', author: '', pages: 608 })
  })
  it('say what a day takes, and hold still while today is read', () => {
    const first = paceOf(book(), '2027-03-01')!
    expect(first).toMatchObject({ perDay: 10, tonight: 10, ahead: 0, left: 300 })
    const behind = book({ page: 50, log: { '': 0, '2027-03-05': 50 } })
    expect(paceOf(behind, '2027-03-11')).toMatchObject({ perDay: 13, tonight: 63, ahead: -50 })
    expect(paceLine(paceOf(behind, '2027-03-11')!)).toBe('50 pages behind')
    expect(paceOf({ ...behind, page: 63, log: { ...behind.log, '2027-03-11': 63 } }, '2027-03-11')).toMatchObject({ perDay: 13, tonight: 63 })
    expect(paceOf(book({ finishBy: '2027-03-01', page: 100, log: { '': 0, '2027-03-02': 100 } }), '2027-03-20')).toMatchObject({ perDay: 200, ahead: -200 })
  })
  it('count from where they were started, and need pages to have a pace', () => {
    expect(paceOf(book({ page: 150, log: { '': 150 } }), '2027-03-01')).toMatchObject({ perDay: 5, ahead: 0 })
    expect(paceOf(book({ pages: null }), '2027-03-01')).toBe(null)
    expect(paceLine(paceOf(book({ finishBy: null, page: 100, log: { '': 0, '2027-03-10': 100 } }), '2027-03-10')!)).toBe('At this pace, finished 30 Mar')
  })
  it('sort by surname, by title without its article, and by length', () => {
    const all = [book({ id: '1', title: 'The Zebra', author: 'Ann Lee', pages: null }), book({ id: '2', title: 'Apple', author: 'Zoe Bell', pages: 400 }), book({ id: '3', title: 'Moss', pages: 100 })]
    const order = (by: Parameters<typeof sorted>[1]) => sorted(all, by).map((b) => b.id).join('')
    expect([order('title'), order('author'), order('short'), order('long')]).toEqual(['231', '213', '321', '231'])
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
