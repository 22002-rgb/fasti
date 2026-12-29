import type { Activity, Tables } from '../../shared/records'
import { addDays, dayLabel, mondayOf } from '../../shared/time'
import { setActivityDone } from '../data/blocks'
import { change } from '../data/store'
import { useApp, useRows, useTabs } from '../ui/app'
import { AddLine, Choice, DeleteButton, LengthField, Panel, SavedText } from '../ui/fields'
import { Icon } from '../ui/Icon'

const web = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`)
const id = () => crypto.randomUUID()

export function useSaveActivity(a: Activity) {
  const { run } = useApp()
  return (fields: Partial<Tables['activities']>) =>
    void run(change(`Changed ${fields.title ?? a.title}`, null, (tx) => tx.patch('activities', a.id, fields)))
}

/** Finishing offers, without insisting, to note where you left off. */
export function useFinish() {
  const { run, open, now } = useApp()
  return (a: Activity, done: boolean) =>
    run(setActivityDone(a, done, now.date), done ? leftOff(a.id, open) : undefined)
}
export const leftOff = (activityId: string, open: ReturnType<typeof useApp>['open']) => ({
  label: 'Note where you left off',
  run: () => open({ kind: 'left-off', id: activityId }),
})

export function Tick(p: { label: string; done: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={p.done} aria-label={`${p.label} done`} className="circle" onClick={p.onToggle}>
      <i />
    </button>
  )
}

/** What your past self wanted you to see first. */
export function PastSelf({ activity: a }: { activity: Activity }) {
  return (
    <>
      {a.leftOff && <p className="past-self"><small>Where you left off</small>{a.leftOff}</p>}
      {a.message && <p className="past-self"><small>From your past self</small>{a.message}</p>}
    </>
  )
}

function CheckList({ activity: a }: { activity: Activity }) {
  const save = useSaveActivity(a)
  return (
    <div>
      <h3>Checklist</h3>
      <ul className="lines">
        {a.checklist.map((c) => (
          <li key={c.id}>
            <label className="tick">
              <input
                type="checkbox"
                checked={c.done}
                onChange={() => save({ checklist: a.checklist.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)) })}
              />
              {c.text}
            </label>
            <button
              type="button"
              className="icon-button"
              aria-label={`Remove ${c.text}`}
              onClick={() => save({ checklist: a.checklist.filter((x) => x.id !== c.id) })}
            ><Icon name="close" /></button>
          </li>
        ))}
      </ul>
      <AddLine label="New checklist item" onAdd={(text) => save({ checklist: [...a.checklist, { id: id(), text, done: false }] })} />
    </div>
  )
}

function Links({ activity: a }: { activity: Activity }) {
  const save = useSaveActivity(a)
  return (
    <div>
      <h3>Links</h3>
      <ul className="lines">
        {a.links.map((l) => (
          <li key={l.id}>
            <a href={web(l.url)} target="_blank" rel="noreferrer">{l.label}</a>
            <button
              type="button"
              className="icon-button"
              aria-label={`Remove ${l.label}`}
              onClick={() => save({ links: a.links.filter((x) => x.id !== l.id) })}
            ><Icon name="close" /></button>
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
  )
}

/** Notes, links and the rest, one tap away, and already open when there is something to see. */
export function More({ activity: a }: { activity: Activity }) {
  const save = useSaveActivity(a)
  const goals = (useRows('campaigns') ?? []).filter((c) => c.status === 'active' || c.id === a.campaignId)
  return (
    <details className="more" open={!!(a.notes || a.links.length || a.checklist.length) || undefined}>
      <summary>More<small>notes, checklist, links, goal</small></summary>
      <div className="form">
        <SavedText label="Notes" value={a.notes} lines={3} onSave={(notes) => save({ notes })} />
        <CheckList activity={a} />
        <Links activity={a} />
        <Choice
          label="Goal"
          value={a.campaignId ?? ''}
          options={[{ value: '', label: 'None' }, ...goals.map((c) => ({ value: c.id, label: c.title }))]}
          onChange={(c) => save({ campaignId: c || null })}
        />
        <SavedText label="Where I left off" value={a.leftOff} onSave={(text) => save({ leftOff: text })} />
        <SavedText label="A line to your future self" value={a.message} lines={2} onSave={(message) => save({ message })} />
      </div>
    </details>
  )
}

/** Two taps to change a date: open this, press a day. */
export function DueField(p: { value: string | null; onChange: (date: string | null) => void }) {
  const { now } = useApp()
  const quick: [string, string][] = [
    ['Today', now.date], ['Tomorrow', addDays(now.date, 1)], ['Next week', addDays(mondayOf(now.date), 7)],
  ]
  return (
    <div className="field" role="group" aria-label="Due">
      <span>Due{p.value && !quick.some(([, d]) => d === p.value) ? ` ${dayLabel(p.value, now.date)}` : ''}</span>
      <div className="chips">
        {quick.map(([name, d]) => (
          <button key={name} type="button" aria-pressed={p.value === d} onClick={() => p.onChange(d)}>{name}</button>
        ))}
        <input type="date" aria-label="Another date" value={p.value ?? ''} onChange={(e) => p.onChange(e.target.value || null)} />
        {p.value && <button type="button" onClick={() => p.onChange(null)}>No date</button>}
      </div>
    </div>
  )
}

export function ActivityCard(p: { activity: Activity; onPlace: () => void; onClose: () => void }) {
  const a = p.activity
  const { run } = useApp()
  const save = useSaveActivity(a)
  const finish = useFinish()
  const tabs = useTabs() ?? []
  const done = a.doneAt !== null
  return (
    <Panel title={a.title} onClose={p.onClose} bare>
      <div className="form">
        <div className="card-title">
          {a.kind === 'task' || done
            ? <Tick label={a.title} done={done} onToggle={() => { p.onClose(); void finish(a, !done) }} />
            : <span className="lead"><Icon name="repeat" /></span>}
          <SavedText label="Title" hideLabel value={a.title} required onSave={(title) => save({ title })} />
        </div>
        <PastSelf activity={a} />
        {!done && <button type="button" className="primary" onClick={p.onPlace}>Place in the next gap</button>}
        <DueField value={a.dueDate} onChange={(dueDate) => save({ dueDate })} />
        <LengthField label="Usual length" value={a.defaultLength} onChange={(defaultLength) => save({ defaultLength })} />
        <div className="pair">
          <Choice label="List" value={a.tabId} options={tabs.map((t) => ({ value: t.id, label: t.name }))} onChange={(tabId) => save({ tabId })} />
          <Choice
            label="Kind"
            value={a.kind}
            options={[{ value: 'task', label: 'Do once' }, { value: 'routine', label: 'Routine' }]}
            onChange={(kind) => save({ kind })}
          />
        </div>
        <More activity={a} />
        <div className="card-foot">
        {a.kind === 'routine' && !done
          ? <button type="button" onClick={() => { p.onClose(); void finish(a, true) }}>Finish for good</button> : <span />}
        <DeleteButton
          what="to-do"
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
