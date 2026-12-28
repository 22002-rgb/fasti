import type { FormEvent } from 'react'
import type { Range, Slot } from '../../shared/layout'
import type { Activity, Block, Template } from '../../shared/records'
import { DAY_END, DAY_START, formatTime } from '../../shared/time'
import { ActivityDetails } from './ActivityCard'
import { AddLine, Choice, InkField, Panel, SavedText, TimeFields } from '../ui/fields'

export type Draft = Slot & { label: string; ink: boolean }

export function NewBlock(p: {
  draft: Draft
  others: Slot[]
  activities: Activity[]
  onChange: (d: Draft) => void
  onAdd: () => void
  onPick: (a: Activity) => void
  onClose: () => void
}) {
  const { draft } = p
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (draft.label.trim()) p.onAdd()
  }
  const typed = draft.label.trim().toLowerCase()
  const matches = p.activities.filter((a) => a.title.toLowerCase().includes(typed)).slice(0, 8)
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
        {matches.length > 0 && (
          <div className="chips" role="group" aria-label="Or pick an activity">
            {matches.map((a) => (
              <button key={a.id} type="button" onClick={() => p.onPick(a)}>{a.title}</button>
            ))}
          </div>
        )}
        <TimeFields others={p.others} slot={draft} onChange={(s) => p.onChange({ ...draft, ...s })} />
        <InkField name="new-ink" ink={draft.ink} onChange={(ink) => p.onChange({ ...draft, ink })} />
        <button type="submit" className="primary">Add block</button>
      </form>
    </Panel>
  )
}

/** Changes to a block save as you make them, and each can be undone. */
export function EditBlock(p: {
  block: Block
  others: Slot[]
  activity: Activity | undefined
  onChange: (change: Partial<Block>, verb: string) => void
  onDone: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const { block, activity } = p
  return (
    <Panel title="Edit block" onClose={p.onClose}>
      <div className="form">
        {activity?.leftOff && <p className="past-self"><small>Where you left off</small>{activity.leftOff}</p>}
        {activity?.message && <p className="past-self"><small>From your past self</small>{activity.message}</p>}
        <SavedText label="Label" value={block.label} required onSave={(label) => p.onChange({ label }, 'Renamed')} />
        <TimeFields
          others={p.others}
          slot={block}
          onChange={(s) => p.onChange(s, s.startMin === undefined ? 'Resized' : 'Moved')}
        />
        <InkField name="ink" ink={block.ink} onChange={(ink) => p.onChange({ ink }, 'Changed')} />
        <div className="pair">
          <button type="button" className="primary" onClick={p.onDone}>
            {block.done ? 'Mark not done' : 'Mark done'}
          </button>
          <button type="button" onClick={p.onDelete}>Delete</button>
        </div>
        {activity && <ActivityDetails activity={activity} />}
      </div>
    </Panel>
  )
}

const hourList = (from: number, to: number) =>
  Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60)
    .map((m) => ({ value: m, label: formatTime(m) }))

export function DayPanel(p: {
  hours: Range
  templates: Template[]
  hasBlocks: boolean
  onHours: (r: Range) => void
  onApply: (t: Template) => void
  onSaveTemplate: (name: string) => void
  onClose: () => void
}) {
  return (
    <Panel title="Day options" onClose={p.onClose}>
      <div className="form">
        {p.templates.length > 0 && (
          <fieldset className="chips">
            <legend>Apply a day template</legend>
            {p.templates.map((t) => (
              <button key={t.id} type="button" onClick={() => p.onApply(t)}>{t.name}</button>
            ))}
          </fieldset>
        )}
        {p.hasBlocks && <AddLine label="Save this day as a template" button="Save" onAdd={p.onSaveTemplate} />}
        <div className="pair">
          <Choice label="From" value={p.hours.from} options={hourList(DAY_START, p.hours.to - 60)} onChange={(from) => p.onHours({ ...p.hours, from })} />
          <Choice label="To" value={p.hours.to} options={hourList(p.hours.from + 60, DAY_END)} onChange={(to) => p.onHours({ ...p.hours, to })} />
        </div>
        <p>Blocks outside these hours still show.</p>
        <a href="#ordo">Templates and cycles</a>
      </div>
    </Panel>
  )
}
