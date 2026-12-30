import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { MOST } from '../../shared/books'
import { readDay, readLength, readRemind, readTime } from '../../shared/parse'
import { remindLabel } from '../../shared/schedule'
import { DAY_END, DAY_START, addDays, dayLabel, formatLength, formatTime, SNAP } from '../../shared/time'
import { useApp } from './app'

interface TypedProps<T> {
  label: string
  value: T | null
  show: (value: T) => string
  /** Undefined when the words mean nothing. */
  read: (text: string) => T | null | undefined
  onChange: (value: T | null) => void
  /** What an empty box says. Leaving it empty is allowed only with `optional`. */
  placeholder?: string
  optional?: boolean
  /** An example, shown while typing. */
  hint: string
  /** The arrow keys move the value along. */
  step?: (value: T | null, direction: 1 | -1) => T | null
  /** Passes on each keystroke that makes sense, instead of waiting for Enter. */
  live?: boolean
  hideLabel?: boolean
  /** Marks a value as set, in the row under Add. */
  on?: boolean
}

/** A value you type in plain words. Enter or leaving the box keeps it, and nonsense changes nothing. */
export function Typed<T>(p: TypedProps<T>) {
  const said = p.value === null ? '' : p.show(p.value)
  const [text, setText] = useState(said)
  const [wrong, setWrong] = useState(false)
  const typing = useRef(false)
  const hint = useId()
  const latest = useRef(said)
  latest.current = said
  useEffect(() => {
    if (!typing.current) setText(said)
  }, [said])
  const later = useRef(0)
  useEffect(() => () => clearTimeout(later.current), [])

  const understood = (t: string): T | null | undefined => (t.trim() ? p.read(t) : p.optional ? null : undefined)
  const settle = () => {
    // Enter has already kept it, and leaving the box comes after.
    if (!typing.current) return
    typing.current = false
    setWrong(false)
    const next = text === said ? undefined : understood(text)
    setText(next === undefined ? said : next === null ? '' : p.show(next))
    if (next === undefined) return
    p.onChange(next)
    // If it could not be kept, such as a time with no room, the box goes back to the truth.
    clearTimeout(later.current)
    later.current = window.setTimeout(() => !typing.current && setText(latest.current), 600)
  }
  const type = (t: string) => {
    typing.current = true
    setText(t)
    const next = understood(t)
    if (next !== undefined) setWrong(false)
    if (p.live && next !== undefined) p.onChange(next)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      if (text !== said && understood(text) === undefined) {
        e.preventDefault()
        return setWrong(true)
      }
      // In Add, Enter goes on to add the thing. Anywhere else it only keeps the value.
      if (!p.live) e.preventDefault()
      settle()
    }
    const direction = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0
    if (!direction || !p.step) return
    e.preventDefault()
    const next = p.step(understood(text) ?? p.value, direction)
    if (next === null) return
    typing.current = false
    setText(p.show(next))
    p.onChange(next)
  }
  const box = (
    <input
      type="text" className="typed" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={60} enterKeyHint="done"
      aria-label={p.hideLabel ? p.label : undefined} aria-describedby={hint} aria-invalid={wrong || undefined}
      data-on={p.on ? '' : undefined} placeholder={p.placeholder} value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => type(e.target.value)}
      onBlur={settle}
      onKeyDown={key}
    />
  )
  return (
    <div className="typed-box">
      {p.hideLabel ? box : <label>{p.label}{box}</label>}
      <small id={hint} className="hint">{p.hint}</small>
    </div>
  )
}

type Rest<T> = Partial<Omit<TypedProps<T>, 'value' | 'onChange'>>
interface Required<T> { value: T; onChange: (value: T) => void }
const given = <T,>(onChange: (v: T) => void) => (v: T | null) => void (v !== null && onChange(v))
const within = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

const time = {
  label: 'Starts', show: formatTime, read: readTime, hint: 'such as 6pm or 18:30',
  step: (v: number | null, d: number) => within((v ?? 9 * 60) + d * SNAP, DAY_START, DAY_END - SNAP),
}
export const TimeBox = (p: Rest<number> & Required<number>) => <Typed {...time} {...p} onChange={given(p.onChange)} />
export const MaybeTimeBox = (p: Rest<number> & { value: number | null; onChange: (v: number | null) => void }) => <Typed {...time} optional {...p} />

export const LengthBox = (p: Rest<number> & Required<number>) => (
  <Typed
    label="Length" show={formatLength} read={readLength} hint="such as 45m or 1h 30"
    step={(v, d) => within((v ?? SNAP) + d * SNAP, SNAP, DAY_END - DAY_START)} {...p} onChange={given(p.onChange)}
  />
)

/** Hours a week. Longer than a day is fine here. */
export const TargetBox = (p: Rest<number> & Required<number>) => (
  <Typed
    label="Weekly target" show={formatLength} hint="such as 4h" placeholder="None" optional
    read={(t) => {
      const n = Number(t.toLowerCase().replace(/\s*(h|hrs?|hours?)?\s*(a week)?$/, ''))
      return n >= 0 && n <= 100 ? Math.round(n * 60) || null : readLength(t)
    }}
    step={(v, d) => Math.max(0, (v ?? 0) + d * 30) || null} {...p} value={p.value || null} onChange={(v) => p.onChange(v ?? 0)}
  />
)

/** A time that may be longer than a day and needs no rounding, such as a book's. `hours` reads a bare number as hours. */
export const SpanBox = ({ hours, ...p }: Rest<number> & { label: string; hours?: boolean; value: number | null; onChange: (v: number | null) => void }) => (
  <Typed
    show={(v) => formatLength(v) || '0h'} hint="such as 45m or 6h 30"
    read={(t) => (/^0+\s*[hm]?$/i.test(t.trim()) ? 0 : readLength(hours && /^[\d.,\s]+$/.test(t) ? `${t.trim()}h` : t, MOST, 5))}
    step={(v, d) => within((v ?? 0) + d * SNAP, 0, MOST)} {...p}
  />
)

/** `past` lets a day without a year be one that has been. */
export function DayBox({ past, ...p }: Rest<string> & { past?: boolean; value: string | null; onChange: (v: string | null) => void }) {
  const { now } = useApp()
  return (
    <Typed
      label="Day" show={(d) => dayLabel(d, now.date)} read={(t) => readDay(t, now.date, past)} hint="such as fri or 12 march"
      step={(v, d) => addDays(v ?? now.date, d)} {...p}
    />
  )
}

export const RemindBox = (p: Rest<number> & { value: number | null; onChange: (v: number | null) => void }) => (
  <Typed label="Reminder" show={remindLabel} read={readRemind} hint="such as 10m or 1h, or none" placeholder="None" optional {...p} />
)

/** A plain number, such as a page. */
export const NumberBox = ({ most, ...p }: Rest<number> & { label: string; hint: string; most?: number; value: number | null; onChange: (v: number | null) => void }) => (
  <Typed
    show={String} step={(v, d) => within((v ?? 0) + d, 0, most ?? 99_999)} {...p}
    read={(t) => {
      const n = /^\s*(?:p(?:age)?\.?\s*)?(\d{1,5})\s*(?:p|pages?)?\s*$/i.exec(t)
      return n ? Math.min(Number(n[1]), most ?? 99_999) : undefined
    }}
  />
)
