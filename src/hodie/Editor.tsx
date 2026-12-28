import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import type { Block } from '../data/db'
import { gaps, type Slot } from '../domain/layout'
import { formatLength, formatTime, SNAP } from '../domain/time'

/** Every start where this length fits, and every length that fits from this start. */
function choices(others: Slot[], slot: Slot) {
  const open = gaps(others)
  const starts: number[] = []
  for (const g of open)
    for (let m = g.from; m + slot.lengthMin <= g.to; m += SNAP) starts.push(m)
  const until = open.find((g) => g.from <= slot.startMin && slot.startMin < g.to)?.to ?? 0
  const lengths: number[] = []
  for (let l = SNAP; slot.startMin + l <= until; l += SNAP) lengths.push(l)
  return { starts, lengths }
}

function Panel(p: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <section className="panel" aria-label={p.title}>
      <div className="panel-head">
        <h2>{p.title}</h2>
        <button type="button" onClick={p.onClose}>
          Close
        </button>
      </div>
      {p.children}
    </section>
  )
}

function TimeFields(p: { others: Slot[]; slot: Slot; onChange: (s: Partial<Slot>) => void }) {
  const { starts, lengths } = choices(p.others, p.slot)
  return (
    <div className="pair">
      <label>
        Starts
        <select
          value={p.slot.startMin}
          onChange={(e) => p.onChange({ startMin: Number(e.target.value) })}
        >
          {starts.map((m) => (
            <option key={m} value={m}>
              {formatTime(m)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Length
        <select
          value={p.slot.lengthMin}
          onChange={(e) => p.onChange({ lengthMin: Number(e.target.value) })}
        >
          {lengths.map((l) => (
            <option key={l} value={l}>
              {formatLength(l)}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

function InkField(p: { name: string; ink: boolean; onChange: (ink: boolean) => void }) {
  return (
    <fieldset className="ink">
      <legend>Kind</legend>
      {[false, true].map((ink) => (
        <label key={String(ink)}>
          <input
            type="radio"
            name={p.name}
            checked={p.ink === ink}
            onChange={() => p.onChange(ink)}
          />
          <span>{ink ? 'Ink: fixed' : 'Pencil: may move'}</span>
        </label>
      ))}
    </fieldset>
  )
}

export type Draft = Slot & { label: string; ink: boolean }

export function NewBlock(p: {
  draft: Draft
  others: Slot[]
  onChange: (d: Draft) => void
  onAdd: () => void
  onClose: () => void
}) {
  const { draft } = p
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (draft.label.trim()) p.onAdd()
  }
  return (
    <Panel title="New block" onClose={p.onClose}>
      <form onSubmit={submit}>
        <label>
          Label
          <input
            autoFocus
            required
            maxLength={120}
            enterKeyHint="done"
            autoComplete="off"
            value={draft.label}
            onChange={(e) => p.onChange({ ...draft, label: e.target.value })}
          />
        </label>
        <TimeFields
          others={p.others}
          slot={draft}
          onChange={(s) => p.onChange({ ...draft, ...s })}
        />
        <InkField name="new-ink" ink={draft.ink} onChange={(ink) => p.onChange({ ...draft, ink })} />
        <button type="submit" className="primary">
          Add block
        </button>
      </form>
    </Panel>
  )
}

/** Changes to an existing block save as you make them, and each can be undone. */
export function EditBlock(p: {
  block: Block
  others: Slot[]
  onChange: (change: Partial<Block>, verb: string) => void
  onDelete: () => void
  onClose: () => void
}) {
  const { block } = p
  const [label, setLabel] = useState(block.label)
  useEffect(() => setLabel(block.label), [block.label])

  const commit = () => {
    const clean = label.trim()
    if (!clean) setLabel(block.label)
    else if (clean !== block.label) p.onChange({ label: clean }, 'Renamed')
  }
  // Closing the panel or leaving the app must not lose a half-finished rename.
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

  return (
    <Panel title="Edit block" onClose={p.onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          commit()
        }}
      >
        <label>
          Label
          <input
            maxLength={120}
            enterKeyHint="done"
            autoComplete="off"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={commit}
          />
        </label>
        <TimeFields
          others={p.others}
          slot={block}
          onChange={(s) => p.onChange(s, s.startMin === undefined ? 'Resized' : 'Moved')}
        />
        <InkField name="ink" ink={block.ink} onChange={(ink) => p.onChange({ ink }, 'Changed')} />
        <div className="pair">
          <button
            type="button"
            className="primary"
            onClick={() => p.onChange({ done: !block.done }, block.done ? 'Reopened' : 'Finished')}
          >
            {block.done ? 'Mark not done' : 'Mark done'}
          </button>
          <button type="button" onClick={p.onDelete}>
            Delete
          </button>
        </div>
      </form>
    </Panel>
  )
}
