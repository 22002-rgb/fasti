import { type ReactNode, useEffect, useRef, useState } from 'react'
import { gaps, type Slot, WHOLE_DAY } from '../../shared/layout'
import { formatLength, formatTime, SNAP } from '../../shared/time'

export function Panel(p: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <section className="panel" aria-label={p.title}>
      <div className="panel-head">
        <h2>{p.title}</h2>
        <button type="button" onClick={p.onClose}>Close</button>
      </div>
      {p.children}
    </section>
  )
}

/** Text that saves when you leave it, including by closing the panel or the app. */
export function SavedText(p: {
  label: string
  value: string
  onSave: (text: string) => void
  lines?: number
  required?: boolean
  placeholder?: string
  hideLabel?: boolean
}) {
  const [text, setText] = useState(p.value)
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setText(p.value)
  }, [p.value])
  const commit = () => {
    const clean = text.trim()
    if (p.required && !clean) setText(p.value)
    else if (clean !== p.value) p.onSave(clean)
  }
  const latest = useRef(commit)
  latest.current = commit
  useEffect(() => {
    const leave = () => document.hidden && latest.current()
    document.addEventListener('visibilitychange', leave)
    return () => {
      document.removeEventListener('visibilitychange', leave)
      latest.current()
    }
  }, [])
  const shared = {
    value: text,
    placeholder: p.placeholder,
    autoComplete: 'off',
    'aria-label': p.hideLabel ? p.label : undefined,
    onFocus: () => (focused.current = true),
    onBlur: () => {
      focused.current = false
      commit()
    },
  }
  const field = p.lines ? (
    <textarea {...shared} rows={p.lines} maxLength={20_000} onChange={(e) => setText(e.target.value)} />
  ) : (
    <input
      {...shared}
      maxLength={500}
      enterKeyHint="done"
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return
        e.preventDefault()
        commit()
      }}
    />
  )
  return p.hideLabel ? field : <label>{p.label}{field}</label>
}

/** A one-line box that adds something and empties itself. */
export function AddLine(p: { label: string; button?: string; onAdd: (text: string) => void }) {
  const [text, setText] = useState('')
  return (
    <form
      className="add-line"
      onSubmit={(e) => {
        e.preventDefault()
        if (!text.trim()) return
        p.onAdd(text.trim())
        setText('')
      }}
    >
      <input
        aria-label={p.label}
        placeholder={p.label}
        maxLength={300}
        autoComplete="off"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit">{p.button ?? 'Add'}</button>
    </form>
  )
}

export function Choice<T extends string | number>(p: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <label>
      {p.label}
      <select
        value={p.value}
        onChange={(e) => p.onChange(p.options.find((o) => String(o.value) === e.target.value)!.value)}
      >
        {p.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

const LENGTHS = Array.from({ length: 48 }, (_, i) => (i + 1) * SNAP)
export const LengthChoice = (p: { label?: string; value: number; onChange: (v: number) => void }) => (
  <Choice
    label={p.label ?? 'Length'}
    value={p.value}
    options={LENGTHS.map((l) => ({ value: l, label: formatLength(l) }))}
    onChange={p.onChange}
  />
)

/** Start and length, offering only what fits around the other blocks. */
export function TimeFields(p: { others: Slot[]; slot: Slot; onChange: (s: Partial<Slot>) => void }) {
  const open = gaps(p.others, WHOLE_DAY)
  const starts: number[] = []
  for (const g of open)
    for (let m = g.from; m + p.slot.lengthMin <= g.to; m += SNAP) starts.push(m)
  const until = open.find((g) => g.from <= p.slot.startMin && p.slot.startMin < g.to)?.to ?? 0
  const lengths: number[] = []
  for (let l = SNAP; p.slot.startMin + l <= until; l += SNAP) lengths.push(l)
  return (
    <div className="pair">
      <Choice
        label="Starts"
        value={p.slot.startMin}
        options={starts.map((m) => ({ value: m, label: formatTime(m) }))}
        onChange={(startMin) => p.onChange({ startMin })}
      />
      <Choice
        label="Length"
        value={p.slot.lengthMin}
        options={lengths.map((l) => ({ value: l, label: formatLength(l) }))}
        onChange={(lengthMin) => p.onChange({ lengthMin })}
      />
    </div>
  )
}

export function InkField(p: { name: string; ink: boolean; onChange: (ink: boolean) => void }) {
  return (
    <fieldset className="ink">
      <legend>Kind</legend>
      {[false, true].map((ink) => (
        <label key={String(ink)}>
          <input type="radio" name={p.name} checked={p.ink === ink} onChange={() => p.onChange(ink)} />
          <span>{ink ? 'Ink: fixed' : 'Pencil: may move'}</span>
        </label>
      ))}
    </fieldset>
  )
}

/** Deleting asks once more in place, since some things hold more than one screen shows. */
export function DeleteButton(p: { what: string; onDelete: () => void }) {
  const [sure, setSure] = useState(false)
  return (
    <button type="button" onClick={() => (sure ? p.onDelete() : setSure(true))}>
      {sure ? `Really delete ${p.what}?` : `Delete ${p.what}`}
    </button>
  )
}
