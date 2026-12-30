import { type ReactNode, useMemo } from 'react'
import { notesHtml } from '../../shared/notes'

const PLAIN = new Set(['P', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'BLOCKQUOTE', 'PRE', 'CODE', 'STRONG', 'EM', 'S', 'U', 'BR', 'HR'])

/** Only known tags come through, without any of their attributes, so nothing in notes can run. */
function draw(node: Node, key: number): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent
  if (!(node instanceof Element)) return null
  const inside = [...node.childNodes].map(draw)
  if (node.tagName === 'A') {
    const href = node.getAttribute('href') ?? ''
    return /^(https?|mailto):/i.test(href) ? <a key={key} href={href} target="_blank" rel="noreferrer">{inside}</a> : inside
  }
  if (!PLAIN.has(node.tagName)) return inside
  // Headings inside notes sit below the ones on the page.
  const Tag = node.tagName.replace(/^H\d$/, 'H4').toLowerCase() as 'p'
  return inside.length ? <Tag key={key}>{inside}</Tag> : <Tag key={key} />
}

/** Notes to read. */
export function Rich({ text }: { text: string }) {
  const parts = useMemo(() => [...new DOMParser().parseFromString(notesHtml(text), 'text/html').body.childNodes].map(draw), [text])
  return <div className="rich">{parts}</div>
}
