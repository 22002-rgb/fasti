import { type ClipboardEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react'
import type { Check } from '../../shared/records'

const LINK = /(?:https?:\/\/|www\.)[^\s<>"]+[^\s<>".,;:!?)]|(?<![\w@.-])(?:[a-z0-9-]+\.)+(?:com|org|net|edu|gov|io|app|dev|eu|co\.uk|ac\.uk)\b(?:\/[^\s<>"]*[^\s<>".,;:!?)])?/gi
const web = (url: string) => (/^https?:/i.test(url) ? url : `https://${url}`)

/** Notes to read, with addresses you can press. */
export function Linked({ text }: { text: string }) {
  const parts = []
  let at = 0
  for (const m of text.matchAll(LINK)) {
    parts.push(text.slice(at, m.index), <a key={m.index} href={web(m[0])} target="_blank" rel="noreferrer">{m[0].replace(/^https?:\/\/(www\.)?/i, '')}</a>)
    at = m.index + m[0].length
  }
  return <p className="linked">{parts}{text.slice(at)}</p>
}

/** The addresses in notes being written, as those inside a text box cannot be pressed. */
export function LinksIn({ text }: { text: string }) {
  const found = [...new Set([...text.matchAll(LINK)].map((m) => m[0]))]
  if (!found.length) return null
  return (
    <p className="links-in">
      {found.map((url) => <a key={url} href={web(url)} target="_blank" rel="noreferrer">{url.replace(/^https?:\/\/(www\.)?/i, '')}</a>)}
    </p>
  )
}

/** Changes are worked out from the steps as saved, so quick typing never loses one. */
export type ChangeSteps = (work: (steps: Check[]) => Check[]) => void

function Step(p: { step: Check; onText: (text: string) => void; onTick: () => void; onRemove: () => void; onNext: () => void }) {
  const [text, setText] = useState(p.step.text)
  useEffect(() => setText(p.step.text), [p.step.text])
  const commit = () => {
    if (!text.trim()) p.onRemove()
    else if (text.trim() !== p.step.text) p.onText(text.trim())
  }
  return (
    <li data-done={p.step.done ? '' : undefined}>
      <input type="checkbox" aria-label={`${p.step.text} done`} checked={p.step.done} onChange={p.onTick} />
      <input
        type="text" className="step" aria-label={`Step: ${p.step.text}`} maxLength={300} autoComplete="off" value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            p.onNext()
          }
          if (e.key === 'Backspace' && !text) {
            e.preventDefault()
            p.onNext()
          }
        }}
      />
    </li>
  )
}

/** A task broken into smaller parts. Enter adds the next, and emptying one removes it. */
export function Steps({ steps, onChange }: { steps: Check[]; onChange: ChangeSteps }) {
  const [text, setText] = useState('')
  const last = useRef<HTMLInputElement>(null)
  const put = (lines: string[]) => {
    const made = lines.map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean)
      .map((t) => ({ id: crypto.randomUUID(), text: t, done: false }))
    if (made.length) onChange((all) => [...all, ...made])
    setText('')
  }
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return
    // An empty line lets Enter through, so in Add it adds the task.
    if (!text.trim()) return
    e.preventDefault()
    put([text])
  }
  const paste = (e: ClipboardEvent) => {
    const lines = e.clipboardData.getData('text').split(/\r?\n/).filter((l) => l.trim())
    if (lines.length < 2) return
    e.preventDefault()
    put(lines)
  }
  const next = () => last.current?.focus()
  return (
    <ul className="steps" aria-label="Steps">
      {steps.map((s) => (
        <Step
          key={s.id} step={s} onNext={next}
          onText={(t) => onChange((all) => all.map((x) => (x.id === s.id ? { ...x, text: t } : x)))}
          onTick={() => onChange((all) => all.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)))}
          onRemove={() => onChange((all) => all.filter((x) => x.id !== s.id))}
        />
      ))}
      <li className="new">
        <i aria-hidden="true" />
        <input
          ref={last} type="text" className="step" aria-label="Add a step" placeholder={steps.length ? 'Next step' : 'Add a step'}
          maxLength={300} autoComplete="off" enterKeyHint="next" value={text}
          onChange={(e) => setText(e.target.value)} onKeyDown={key} onPaste={paste} onBlur={() => put([text])}
        />
      </li>
    </ul>
  )
}
