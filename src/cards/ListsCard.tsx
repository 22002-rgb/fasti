import { KINDS } from '../../shared/activities'
import type { Kind, Tab } from '../../shared/records'
import { db } from '../data/db'
import { change } from '../data/store'
import { useApp, useRows, useTabs } from '../ui/app'
import { AddLine, Panel, SavedText, Segments } from '../ui/fields'
import { Icon } from '../ui/Icon'

/** Lists, and the type of task each one holds. */
export function ListsCard({ onClose }: { onClose: () => void }) {
  const { run } = useApp()
  const tabs = useTabs() ?? []
  const live = (useRows('activities') ?? []).filter((a) => a.doneAt === null)
  const swap = (a: Tab, b: Tab) =>
    void run(change('Moved a list', null, async (tx) => {
      await tx.patch('tabs', a.id, { order: b.order })
      await tx.patch('tabs', b.id, { order: a.order })
    }))
  const setKind = (t: Tab, kind: Kind) =>
    void run(change(`Changed ${t.name}`, null, async (tx) => {
      await tx.patch('tabs', t.id, { kind })
      for (const a of await db.activities.filter((x) => x.tabId === t.id && x.deletedAt === null).toArray())
        await tx.patch('activities', a.id, { kind })
    }))
  return (
    <Panel title="Edit lists" onClose={onClose}>
      <ul className="edit-lists">
        {tabs.map((t, i) => {
          const full = live.some((a) => a.tabId === t.id)
          return (
            <li key={t.id}>
              <div>
                <SavedText
                  label={`Name of ${t.name}`}
                  hideLabel
                  required
                  value={t.name}
                  onSave={(name) => void run(change('Renamed a list', null, (tx) => tx.patch('tabs', t.id, { name })))}
                />
                <button type="button" className="icon-button" disabled={i === 0} aria-label={`Move ${t.name} up`} onClick={() => swap(t, tabs[i - 1])}><Icon name="up" /></button>
                <button type="button" className="icon-button" disabled={i === tabs.length - 1} aria-label={`Move ${t.name} down`} onClick={() => swap(t, tabs[i + 1])}><Icon name="down" /></button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove ${t.name}`}
                  title={full ? 'Empty this list first' : 'Remove'}
                  disabled={tabs.length === 1 || full}
                  onClick={() => void run(change(`Removed ${t.name}`, null, (tx) => tx.remove('tabs', t.id)))}
                ><Icon name="trash" /></button>
              </div>
              <Segments label={`Type of ${t.name}`} hideLabel value={t.kind ?? 'task'} options={KINDS} onChange={(kind) => setKind(t, kind)} />
            </li>
          )
        })}
      </ul>
      <AddLine
        label="New list"
        onAdd={(name) =>
          void run(change(`Added ${name}`, null, async (tx) => {
            // Read afresh, as Enter can come before this card has loaded.
            const last = Math.max(0, ...(await db.tabs.toArray()).map((t) => t.order))
            return tx.add('tabs', { name, order: last + 1, kind: 'task' })
          }))}
      />
      <dl className="kinds">
        {KINDS.map((k) => <div key={k.value}><dt>{k.label}</dt><dd>{k.about}</dd></div>)}
      </dl>
    </Panel>
  )
}
