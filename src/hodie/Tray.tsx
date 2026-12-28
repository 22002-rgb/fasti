import { type PointerEvent, useState } from 'react'
import type { Activity, Tab } from '../../shared/records'
import { formatLength, shortDate } from '../../shared/time'
import { change } from '../data/store'
import { useApp } from '../ui/app'
import { AddLine, Panel, SavedText } from '../ui/fields'
import { newActivity } from './ActivityCard'

interface Props {
  tabs: Tab[]
  activities: Activity[]
  must: Activity[]
  onLift: (e: PointerEvent<HTMLElement>, a: Activity) => void
  onOpen: (a: Activity) => void
  onPlace: (a: Activity) => void
  onEditTabs: () => void
  blocked: () => boolean
}

export function MustToday(p: { must: Activity[]; today: string; onPlace: (a: Activity) => void }) {
  if (!p.must.length) return null
  return (
    <section className="must" aria-label="Must today">
      <h2>Must today</h2>
      <ul>
        {p.must.slice(0, 5).map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => p.onPlace(a)} aria-label={`Place ${a.title}`}>
              {a.title}
              {a.dueDate && (
                <small data-late={a.dueDate <= p.today ? '' : undefined}>
                  {a.dueDate < p.today ? 'overdue' : a.dueDate === p.today ? 'due today' : `due ${shortDate(a.dueDate)}`}
                </small>
              )}
            </button>
          </li>
        ))}
      </ul>
      {p.must.length > 5 && <p>and {p.must.length - 5} more in the list below</p>}
    </section>
  )
}

export function Tray(p: Props) {
  const { run } = useApp()
  const [chosen, setChosen] = useState<string | null>(null)
  const tab = p.tabs.find((t) => t.id === chosen) ?? p.tabs[0]
  if (!tab) return null
  const items = p.activities.filter((a) => a.tabId === tab.id && a.doneAt === null)
  return (
    <section className="tray" aria-label="Activities">
      <div className="tabs" role="tablist">
        {p.tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={t.id === tab.id} onClick={() => setChosen(t.id)}>
            {t.name}
          </button>
        ))}
        <button type="button" className="quiet" onClick={p.onEditTabs}>Edit tabs</button>
      </div>
      <ul className="cards">
        {items.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              className="card"
              onPointerDown={(e) => p.onLift(e, a)}
              onClick={() => !p.blocked() && p.onOpen(a)}
              onContextMenu={(e) => e.preventDefault()}
            >
              <span>{a.title}</span>
              <small>
                {a.dueDate && `due ${shortDate(a.dueDate)} · `}
                {formatLength(a.defaultLength)}
              </small>
            </button>
          </li>
        ))}
      </ul>
      <AddLine
        label={`Add to ${tab.name}`}
        onAdd={(title) =>
          void run(change(`Added ${title}`, null, (tx) => tx.add('activities', newActivity(title, tab.id, tab.must))))}
      />
    </section>
  )
}

export function TabsPanel(p: { tabs: Tab[]; activities: Activity[]; onClose: () => void }) {
  const { run } = useApp()
  const swap = (a: Tab, b?: Tab) =>
    b && void run(change('Moved a tab', null, async (tx) => {
      await tx.patch('tabs', a.id, { order: b.order })
      await tx.patch('tabs', b.id, { order: a.order })
    }))
  return (
    <Panel title="Edit tabs" onClose={p.onClose}>
      <ul className="lines">
        {p.tabs.map((t, i) => (
          <li key={t.id}>
            <SavedText
              label={`Name of ${t.name}`}
              hideLabel
              required
              value={t.name}
              onSave={(name) => void run(change('Renamed a tab', null, (tx) => tx.patch('tabs', t.id, { name })))}
            />
            <button type="button" disabled={i === 0} aria-label={`Move ${t.name} left`} onClick={() => swap(t, p.tabs[i - 1])}>↑</button>
            <button type="button" disabled={i === p.tabs.length - 1} aria-label={`Move ${t.name} right`} onClick={() => swap(t, p.tabs[i + 1])}>↓</button>
            <button
              type="button"
              aria-label={`Remove ${t.name}`}
              disabled={p.tabs.length === 1 || p.activities.some((a) => a.tabId === t.id && a.doneAt === null)}
              onClick={() => void run(change(`Removed ${t.name}`, null, (tx) => tx.remove('tabs', t.id)))}
            >×</button>
          </li>
        ))}
      </ul>
      <p>A tab can be removed once it is empty.</p>
      <AddLine
        label="New tab"
        onAdd={(name) =>
          void run(change(`Added ${name}`, null, (tx) =>
            tx.add('tabs', { name, must: false, order: Math.max(...p.tabs.map((t) => t.order)) + 1 })))}
      />
    </Panel>
  )
}
