import type { ReactNode } from 'react'
import { byDue, dueOf, KINDS } from '../../shared/activities'
import type { Activity, Tab } from '../../shared/records'
import { addDays, dayLabel } from '../../shared/time'
import { Lead, useSaveActivity } from '../cards/ActivityCard'
import { renameActivity } from '../data/blocks'
import { useApp, useRows, useTabs } from '../ui/app'
import { SavedText } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'
import { DayBox } from '../ui/typed'

/** Tick, rename and date a task without opening it. */
function Row({ activity: a, list }: { activity: Activity; list?: string }) {
  const { now, open, run } = useApp()
  const save = useSaveActivity(a)
  const goal = useRows('campaigns')?.find((c) => c.id === a.campaignId)
  const done = a.doneAt !== null
  const due = dueOf(a)
  return (
    <li className="task" data-quiet={done ? '' : undefined}>
      <Lead activity={a} />
      <SavedText label={`Rename ${a.title}`} hideLabel required value={a.title} onSave={(title) => void run(renameActivity(a, title))} />
      <small className="wide-only">{[
        a.checklist.length && `${a.checklist.filter((s) => s.done).length}/${a.checklist.length}`, goal?.title, list,
      ].filter(Boolean).join(' · ')}</small>
      {!done && a.kind !== 'routine' && (
        <div className="due-box" data-late={due !== null && due <= now.date ? '' : undefined}>
          <DayBox label={`Due date of ${a.title}`} hideLabel optional placeholder="No date" value={due} onChange={(dueDate) => save({ dueDate })} />
        </div>
      )}
      <button type="button" className="icon-button" aria-label={`Open ${a.title}`} title="Notes, steps and goal" onClick={() => open({ kind: 'activity', id: a.id })}><Icon name="edit" /></button>
    </li>
  )
}

export function Tasks({ view }: { view: string }) {
  const { now, add, open } = useApp()
  const tabs = useTabs()
  const all = useRows('activities')
  if (!tabs || !all) return null
  const live = all.filter((a) => a.doneAt === null)
  const nameOf = (a: Activity) => tabs.find((t) => t.id === a.tabId)?.name
  const views = [['', 'All'], ...tabs.map((t) => [t.id, t.name]), ['upcoming', 'Upcoming'], ['done', 'Done']]
  const title = views.find(([id]) => id === view)?.[1] ?? 'All'

  const groups: { name: string; rows: Activity[]; tab?: Tab }[] = (() => {
    if (view === 'upcoming') {
      const dated = live.filter((a) => dueOf(a) !== null).sort(byDue)
      const late = dated.filter((a) => dueOf(a)! < now.date)
      const days = Map.groupBy(dated.filter((a) => dueOf(a)! >= now.date), (a) => dueOf(a)!)
      return [{ name: 'Overdue', rows: late }, ...[...days].map(([d, rows]) => ({ name: dayLabel(d, now.date), rows }))]
        .filter((g) => g.rows.length)
    }
    if (view === 'done') {
      const done = all.filter((a) => a.doneAt !== null).sort((a, b) => b.doneAt! - a.doneAt!)
      const week = new Date(`${addDays(now.date, -7)}T00:00:00`).getTime()
      return [
        { name: 'Last seven days', rows: done.filter((a) => a.doneAt! >= week) },
        { name: 'Earlier', rows: done.filter((a) => a.doneAt! < week).slice(0, 100) },
      ].filter((g) => g.rows.length)
    }
    const chosen = tabs.filter((t) => t.id === view)
    return (chosen.length ? chosen : tabs)
      .map((tab) => ({ name: tab.name, tab, rows: live.filter((a) => a.tabId === tab.id).sort(byDue) }))
  })()

  const empty: ReactNode = view === 'done' ? 'Finished tasks gather here.' : 'Nothing has a date.'
  return (
    <>
      <Bar title="Tasks">
        <nav className="filter" aria-label="Task views">
          {views.map(([id, name]) => (
            <a key={id} href={`#tasks${id && `/${encodeURIComponent(id)}`}`} aria-current={title === name ? 'page' : undefined}>{name}</a>
          ))}
          <button type="button" className="icon-button" aria-label="Edit lists" title="Edit lists" onClick={() => open({ kind: 'lists' })}><Icon name="more" /></button>
        </nav>
      </Bar>
      <main className="page tasks">
        {groups.map((g) => (
          <section key={g.tab?.id ?? g.name} aria-label={g.name}>
            <h2>
              {g.name}
              {g.tab && <small>{KINDS.find((k) => k.value === g.tab!.kind)?.about}</small>}
            </h2>
            <ul>
              {g.rows.map((a) => <Row key={a.id} activity={a} list={g.tab ? undefined : nameOf(a)} />)}
              {g.tab && (
                <li><button type="button" className="add-row" aria-label={`Add to ${g.name}`} onClick={() => add({ tabId: g.tab!.id })}><Icon name="add" />Add</button></li>
              )}
            </ul>
          </section>
        ))}
        {groups.length === 0 && <p className="empty">{empty}</p>}
      </main>
    </>
  )
}
