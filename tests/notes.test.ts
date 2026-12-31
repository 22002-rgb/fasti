import { describe, expect, it } from 'vitest'
import { isHtml, notesHtml, notesText } from '../shared/notes'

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
