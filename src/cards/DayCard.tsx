import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import type { EventKind } from '../../shared/records'
import { DAY_END, DAY_START, dayLabel, formatDate, formatTime, shortDate } from '../../shared/time'
import { useDays } from '../calendar/useDays'
import { applyTemplate } from '../data/blocks'
import { DEFAULT_HOURS, getHours, setHours } from '../data/prefs'
import { change } from '../data/store'
import { useApp, usePage, useRows } from '../ui/app'
import { AddLine, Choice, Panel } from '../ui/fields'
import { Icon } from '../ui/Icon'

const hourList = (from: number, to: number) =>
  Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60).map((m) => ({ value: m, label: formatTime(m) }))
const KINDS: { value: EventKind; label: string }[] = [
  { value: 'holiday', label: 'Holiday, pauses repeats' },
  { value: 'semester', label: 'Semester date' },
  { value: 'deadline', label: 'Deadline' },
  { value: 'other', label: 'Other' },
]

function MarkForm({ date }: { date: string }) {
  const { run } = useApp()
  const [event, setEvent] = useState({ title: '', endDate: date, kind: 'holiday' as EventKind })
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        const title = event.title.trim()
        const endDate = event.endDate < date ? date : event.endDate
        if (title && (await run(change(`Added ${title}`, null, (tx) => tx.add('events', { ...event, title, endDate, startDate: date })))))
          setEvent({ ...event, title: '' })
      }}
    >
      <label>Name<input required maxLength={120} autoComplete="off" value={event.title} onChange={(e) => setEvent({ ...event, title: e.target.value })} /></label>
      <div className="pair">
        <Choice label="Kind" value={event.kind} options={KINDS} onChange={(kind) => setEvent({ ...event, kind })} />
        <label>Until<input type="date" min={date} value={event.endDate} onChange={(e) => setEvent({ ...event, endDate: e.target.value || date })} /></label>
      </div>
      <button type="submit">Mark it</button>
    </form>
  )
}

/** Everything about one day: what is on it, its templates, and holidays or dates to mark. */
export function DayCard({ date, onClose }: { date: string; onClose: () => void }) {
  const { run, goDay, open, add, now } = useApp()
  const { page } = usePage()
  const hours = useLiveQuery(getHours) ?? DEFAULT_HOURS
  const day = useDays(date, date).find((d) => d.date === date)
  const templates = useRows('templates') ?? []
  if (!day) return null
  const elsewhere = page !== 'today'
  return (
    <Panel title={formatDate(date)} onClose={onClose}>
      <div className="form">
        {elsewhere && (
          <div className="pair">
            <button type="button" className="primary" onClick={() => add({ due: date })}>Add</button>
            <button type="button" onClick={() => goDay(date)}>Open day</button>
          </div>
        )}
        {day.clashes.map((c) => <p key={c.id} role="alert">No room for {c.label} at {formatTime(c.startMin)}: another block is there.</p>)}
        {(day.events.length > 0 || (elsewhere && (day.campaigns.length || day.due.length || day.blocks.length) > 0)) && (
          <ul className="lines">
            {day.events.map((e) => (
              <li key={e.id}>
                <span>{e.title} <small>{e.endDate > e.startDate ? `${shortDate(e.startDate)} to ${shortDate(e.endDate)}` : e.kind}</small></span>
                <button type="button" className="icon-button" aria-label={`Remove ${e.title}`} onClick={() => void run(change(`Removed ${e.title}`, null, (tx) => tx.remove('events', e.id)))}><Icon name="close" /></button>
              </li>
            ))}
            {elsewhere && (
              <>
                {day.campaigns.map((c) => <li key={c.id}><a className="link" href="#goals">{c.title} <small>goal deadline</small></a></li>)}
                {day.due.map((a) => <li key={a.id}><button type="button" className="link" onClick={() => open({ kind: 'activity', id: a.id })}>{a.title} <small>due</small></button></li>)}
                {day.blocks.map((b) => <li key={b.id}><button type="button" className="link" onClick={() => open({ kind: 'block', id: b.id, date })}>{b.label} <small>{formatTime(b.startMin)}</small></button></li>)}
              </>
            )}
          </ul>
        )}
        {templates.length > 0 && (
          <div className="field" role="group" aria-label="Apply a day template">
            <span>Apply a day template</span>
            <div className="chips">
              {templates.map((t) => (
                <button key={t.id} type="button" onClick={() => { onClose(); void run(applyTemplate(t.name, t.items, date)) }}>{t.name}</button>
              ))}
            </div>
          </div>
        )}
        <details className="more">
          <summary>Mark a holiday or date</summary>
          <MarkForm date={date} />
        </details>
        <details className="more">
          <summary>Templates and hours</summary>
          <div className="form">
            {day.blocks.length > 0 && (
              <AddLine
                label={`Save ${date === now.date ? 'this day' : dayLabel(date, now.date)} as a template`}
                button="Save"
                onAdd={(name) =>
                  void run(change(`Saved ${name}`, null, (tx) =>
                    tx.add('templates', {
                      name,
                      items: day.blocks.map(({ startMin, lengthMin, label, ink, activityId }) => ({
                        id: crypto.randomUUID(), startMin, lengthMin, label, ink, activityId,
                      })),
                    })))}
              />
            )}
            <div className="pair">
              <Choice label="Days show from" value={hours.from} options={hourList(DAY_START, hours.to - 60)} onChange={(from) => void run(setHours({ ...hours, from }))} />
              <Choice label="To" value={hours.to} options={hourList(hours.from + 60, DAY_END)} onChange={(to) => void run(setHours({ ...hours, to }))} />
            </div>
            <a href="#patterns" onClick={onClose}>Repeats and templates</a>
          </div>
        </details>
      </div>
    </Panel>
  )
}
