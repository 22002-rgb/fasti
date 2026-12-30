/**
 * Notes are kept as simple HTML. Ones written before that are plain text, which is turned
 * into the same thing when shown, and saved that way once edited.
 */
const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const LINK = /(?:https?:\/\/|www\.)[^\s<>"]+[^\s<>".,;:!?)]|(?<![\w@.-])(?:[a-z0-9-]+\.)+(?:com|org|net|edu|gov|io|app|dev|eu|co\.uk|ac\.uk)\b(?:\/[^\s<>"]*[^\s<>".,;:!?)])?/gi

const linked = (line: string) => {
  let out = ''
  let at = 0
  for (const m of line.matchAll(LINK)) {
    const url = /^https?:/i.test(m[0]) ? m[0] : `https://${m[0]}`
    out += `${escape(line.slice(at, m.index))}<a href="${escape(url)}">${escape(m[0].replace(/^https?:\/\/(www\.)?/i, ''))}</a>`
    at = m.index + m[0].length
  }
  return out + escape(line.slice(at))
}

export const isHtml = (text: string) => /^\s*<(p|ul|ol|h[1-3]|blockquote|pre|hr)[\s>/]/i.test(text)

export function notesHtml(text: string): string {
  if (!text.trim() || isHtml(text)) return text.trim()
  let out = ''
  let list = ''
  const close = () => {
    if (list) out += `</${list}>`
    list = ''
  }
  for (const line of text.split(/\r?\n/)) {
    const item = /^\s*(?:([-*•·])|\d+[.)])\s+(.*)$/.exec(line)
    const kind = item ? (item[1] ? 'ul' : 'ol') : ''
    if (kind !== list) {
      close()
      if (kind) out += `<${kind}>`
      list = kind
    }
    out += item ? `<li><p>${linked(item[2])}</p></li>` : `<p>${linked(line)}</p>`
  }
  close()
  return out
}

/** The words alone, for searching. */
export const notesText = (text: string) =>
  isHtml(text)
    ? text.replace(/<[^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
    : text
