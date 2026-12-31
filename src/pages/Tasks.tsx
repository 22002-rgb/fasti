import { Fragment, type ReactNode } from 'react'
import { byDue, dueOf, KINDS, starredFirst, timesLabel } from '../../shared/activities'
import type { Activity, Tab } from '../../shared/records'
import { addDays, dayLabel } from '../../shared/time'
import { isStarred, runOf, type Star as Starred } from '../../shared/daily'
import { byId, insideAny, membersOf } from '../../shared/groups'
import { Lead, Star, useSaveActivity } from '../cards/ActivityCard'
import { renameActivity } from '../data/blocks'
import { change } from '../data/store'
import { useDaily, useStars } from '../today/useDaily'
import { useApp, useRows, useTabs } from '../ui/app'
import { AddLine, SavedText } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'
import { DayBox } from '../ui/typed'

/** Tick, rename and date a task without opening it. */
function Row({ activity: a, list, star, inside }: { activity: Activity; list?: string; star?: Starred | null; inside?: boolean }) {
  const { now, open, run } = useApp()
  const save = useSaveActivity(a)
  const goal = useRows('campaigns')?.find((c) => c.id === a.campaignId)
  const done = a.doneAt !== null
  const due = dueOf(a)
  return (
    <li className="task" data-quiet={done ? '' : undefined} data-inside={inside ? '' : undefined}>
      <Lead activity={a} />
      <SavedText label={`Rename ${a.title}`} hideLabel required value={a.title} onSave={(title) => void run(renameActivity(a, title))} />
      <small className="wide-only">{[
        star?.week && timesLabel(a.starTimes), goal?.title, list,
      ].filter(Boolean).join(' · ')}</small>
      {!done && a.kind !== 'routine' && (
        <div className="due-box" data-late={due !== null && due <= now.date ? '' : undefined}>
          <DayBox label={`Due date of ${a.title}`} hideLabel optional placeholder="No date" value={due} onChange={(dueDate) => save({ dueDate })} />
        </div>
      )}
      {!done && <Star activity={a} />}
      <button type="button" className="icon-button" aria-label={`Open ${a.title}`} title="Notes, tasks inside and goal" onClick={() => open({ kind: 'activity', id: a.id })}><Icon name="edit" /></button>
    </li>
  )
}

/** What is kept every day and needs no time, such as no games. Ticked on Today. */
function Habits() {
  const { now, run } = useApp()
  const vows = (useRows('vows') ?? []).sort((a, b) => a.name.localeCompare(b.name))
  const daily = useDaily()
  if (!daily) return null
  return (
    <section aria-label="Habits">
      <h2>Habits <small>One tick a day</small></h2>
      <ul>
        {vows.map((v) => {
          const row = v.active ? runOf(v, now.date, daily) : 0
          return (
            <li key={v.id} className="task" data-quiet={v.active ? undefined : ''}>
              <span className="lead"><Icon name="check" /></span>
              <SavedText label={`Rename ${v.name}`} hideLabel required value={v.name} onSave={(name) => void run(change(`Renamed ${name}`, null, (tx) => tx.patch('vows', v.id, { name })))} />
              {v.active ? <small>{row > 0 && `${row} ${row === 1 ? 'day' : 'days'}`}</small>
                : <button type="button" className="quiet" onClick={() => void run(change(`Resumed ${v.name}`, null, (tx) => tx.patch('vows', v.id, { active: true })))}>Resume</button>}
              <button type="button" className="icon-button" aria-label={`Delete ${v.name}`} title="Delete" onClick={() => void run(change(`Deleted ${v.name}`, null, (tx) => tx.remove('vows', v.id)))}><Icon name="trash" /></button>
            </li>
          )
        })}
      </ul>
      <AddLine
        label="Add a habit"
        onAdd={(name) => void run(change(`Added ${name}`, null, (tx) => tx.add('vows', { name, times: [], startCount: 0, active: true, since: now.date })))}
      />
    </section>
  )
}

export function Tasks({ view }: { view: string }) {
  const { now, add, open } = useApp()
  const tabs = useTabs()
  const all = useRows('activities')
  const stars = useStars()
  if (!tabs || !all || !stars) return null
  const live = all.filter((a) => a.doneAt === null)
  const tasks = byId(all)
  const inside = insideAny(live)
  const starOf = (a: Activity) => stars.on(a, now.date)
  const first = new Set(live.filter((a) => isStarred(a, stars.daily, now.date) || starOf(a)).map((a) => a.id))
  const nameOf = (a: Activity) => tabs.find((t) => t.id === a.tabId)?.name
  const views = [['', 'All'], ...tabs.map((t) => [t.id, t.name]), ['daily', 'Habits'], ['upcoming', 'Upcoming'], ['done', 'Done']]
  const title = views.find(([id]) => id === view)?.[1] ?? 'All'

  const groups: { name: string; rows: Activity[]; tab?: Tab }[] = (() => {
    if (view === 'daily') return []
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
      .map((tab) => ({ name: tab.name, tab, rows: live.filter((a) => a.tabId === tab.id && !inside.has(a.id)).sort(starredFirst(first)) }))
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
              {g.rows.map((a) => (
                <Fragment key={a.id}>
                  <Row activity={a} list={g.tab ? undefined : nameOf(a)} star={starOf(a)} />
                  {/* What is inside a task is listed under it. */}
                  {g.tab && membersOf(a, tasks).filter((m) => m.doneAt === null).map((m) => <Row key={m.id} activity={m} star={starOf(m)} inside />)}
                </Fragment>
              ))}
              {g.tab && (
                <li><button type="button" className="add-row" aria-label={`Add to ${g.name}`} onClick={() => add({ tabId: g.tab!.id })}><Icon name="add" />Add</button></li>
              )}
            </ul>
          </section>
        ))}
        {(view === '' || view === 'daily') && <Habits />}
        {groups.length === 0 && view !== 'daily' && <p className="empty">{empty}</p>}
      </main>
    </>
  )
}
