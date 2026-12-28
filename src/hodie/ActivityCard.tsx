import type { Activity, Tables } from '../../shared/records'
import { change } from '../data/store'
import { useApp, useRows, useTabs } from '../ui/app'
import { AddLine, Choice, DeleteButton, LengthChoice, Panel, SavedText } from '../ui/fields'

const web = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`)
const id = () => crypto.randomUUID()

export function useSaveActivity(a: Activity) {
  const { run } = useApp()
  return (fields: Partial<Tables['activities']>) =>
    void run(change(`Changed ${fields.title ?? a.title}`, null, (tx) => tx.patch('activities', a.id, fields)))
}

/** What sits one tap away: the past self's words, then notes, links and a checklist. */
export function ActivityDetails({ activity: a }: { activity: Activity }) {
  const save = useSaveActivity(a)
  return (
    <div className="details">
      <SavedText label="Where I left off" value={a.leftOff} onSave={(leftOff) => save({ leftOff })} />
      <SavedText label="From your past self" value={a.message} lines={2} onSave={(message) => save({ message })} />
      <SavedText label="Notes" value={a.notes} lines={3} onSave={(notes) => save({ notes })} />
      <div>
        <h3>Checklist</h3>
        <ul className="lines">
          {a.checklist.map((c) => (
            <li key={c.id}>
              <label className="tick">
                <input
                  type="checkbox"
                  checked={c.done}
                  onChange={() =>
                    save({ checklist: a.checklist.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)) })}
                />
                {c.text}
              </label>
              <button
                type="button"
                aria-label={`Remove ${c.text}`}
                onClick={() => save({ checklist: a.checklist.filter((x) => x.id !== c.id) })}
              >×</button>
            </li>
          ))}
        </ul>
        <AddLine
          label="New checklist item"
          onAdd={(text) => save({ checklist: [...a.checklist, { id: id(), text, done: false }] })}
        />
      </div>
      <div>
        <h3>Links</h3>
        <ul className="lines">
          {a.links.map((l) => (
            <li key={l.id}>
              <a href={web(l.url)} target="_blank" rel="noreferrer">{l.label}</a>
              <button
                type="button"
                aria-label={`Remove ${l.label}`}
                onClick={() => save({ links: a.links.filter((x) => x.id !== l.id) })}
              >×</button>
            </li>
          ))}
        </ul>
        <AddLine
          label="Paste a link, then its name"
          onAdd={(text) => {
            const [url, ...name] = text.split(/\s+/)
            save({ links: [...a.links, { id: id(), url, label: name.join(' ') || url }] })
          }}
        />
      </div>
    </div>
  )
}

export function ActivityCard(p: { activity: Activity; onPlace?: () => void; onClose: () => void }) {
  const a = p.activity
  const { run } = useApp()
  const save = useSaveActivity(a)
  const tabs = useTabs() ?? []
  const campaigns = (useRows('campaigns') ?? []).filter((c) => c.status === 'active' || c.id === a.campaignId)
  return (
    <Panel title="Activity" onClose={p.onClose}>
      <div className="form">
        <SavedText label="Title" value={a.title} required onSave={(title) => save({ title })} />
        {p.onPlace && (
          <button type="button" className="primary" onClick={p.onPlace}>Place in the next gap</button>
        )}
        <div className="pair">
          <Choice
            label="Tab"
            value={a.tabId}
            options={tabs.map((t) => ({ value: t.id, label: t.name }))}
            onChange={(tabId) => save({ tabId })}
          />
          <Choice
            label="Type"
            value={a.kind}
            options={[{ value: 'routine', label: 'Routine: stays' }, { value: 'task', label: 'Task: once' }]}
            onChange={(kind) => save({ kind })}
          />
          <LengthChoice label="Usual length" value={a.defaultLength} onChange={(defaultLength) => save({ defaultLength })} />
          <label>
            Due
            <input type="date" value={a.dueDate ?? ''} onChange={(e) => save({ dueDate: e.target.value || null })} />
          </label>
        </div>
        <Choice
          label="Campaign"
          value={a.campaignId ?? ''}
          options={[{ value: '', label: 'None' }, ...campaigns.map((c) => ({ value: c.id, label: c.title }))]}
          onChange={(c) => save({ campaignId: c || null })}
        />
        <ActivityDetails activity={a} />
        <div className="pair">
          <button type="button" onClick={() => save({ doneAt: a.doneAt === null ? Date.now() : null })}>
            {a.doneAt === null ? 'Mark finished' : 'Bring back'}
          </button>
          <DeleteButton
            what="activity"
            onDelete={() => {
              p.onClose()
              void run(change(`Deleted ${a.title}`, null, (tx) => tx.remove('activities', a.id)))
            }}
          />
        </div>
      </div>
    </Panel>
  )
}

export function newActivity(title: string, tabId: string, must: boolean): Omit<Activity, 'id' | 'updatedAt' | 'deletedAt'> {
  return {
    title, tabId, kind: must ? 'task' : 'routine', defaultLength: 60, dueDate: null, campaignId: null,
    notes: '', links: [], checklist: [], message: '', leftOff: '', source: 'user', doneAt: null,
  }
}
