import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'

export { Panel } from './Panel'

/** Text that saves when you leave it, including by closing the panel or the app. */
export function SavedText(p: {
  label: string
  value: string
  onSave: (text: string) => void
  lines?: number
  required?: boolean
  placeholder?: string
  hideLabel?: boolean
  focus?: boolean
  onEnter?: () => void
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
    autoFocus: p.focus,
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
        p.onEnter?.()
      }}
    />
  )
  return p.hideLabel ? field : <label>{p.label}{field}</label>
}

/** A one-line box that adds something and empties itself. */
export function AddLine(p: { label: string; placeholder?: string; button?: string; onAdd: (text: string) => void }) {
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
        placeholder={p.placeholder ?? p.label}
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

/** The colour that marks a type of day. A plain day has none. */
export const Swatch = ({ hue }: { hue?: number | null }) => <i className="swatch" data-hue={hue ?? undefined} aria-hidden="true" />

export function StarButton(p: { title: string; on: boolean; lit?: boolean; says: string; onPress: () => void }) {
  return (
    <button type="button" className="icon-button star" aria-pressed={p.on} data-lit={p.lit ? '' : undefined} aria-label={`Star ${p.title}`} title={p.says} onClick={p.onPress}><Icon name="star" /></button>
  )
}

/** A few choices side by side, for when there are too few to need a menu. */
export function Segments<T extends string>(p: { label: string; value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; hideLabel?: boolean }) {
  return (
    <div className="field" role="group" aria-label={p.label}>
      {!p.hideLabel && <span>{p.label}</span>}
      <div className="chips">
        {p.options.map((o) => (
          <button key={o.value} type="button" aria-pressed={p.value === o.value} onClick={() => p.onChange(o.value)}>{o.label}</button>
        ))}
      </div>
    </div>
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
