import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { byDue } from '../../shared/activities'
import { isThinning, progress, record, weeklyMinutes } from '../../shared/campaigns'
import type { Activity, Block, CalendarEvent, Campaign } from '../../shared/records'
import { endOf } from '../../shared/layout'
import { addDays, dayLabel, daysBetween, formatLength, formatTime, mondayOf, shortDate } from '../../shared/time'
import { useDays } from '../calendar/useDays'
import { usePlace } from '../cards/Cards'
import { db } from '../data/db'
import { change } from '../data/store'
import { newActivity } from '../cards/ActivityCard'
import { Due, Lead } from '../today/Todo'
import { useApp, useRows, useTabs } from '../ui/app'
import { AddLine, Choice, DeleteButton, Panel, SavedText } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'

const MOST = 5
export const hours = (m: number) => (m ? formatLength(m) : '0h')
const TARGETS = Array.from({ length: 41 }, (_, i) => ({ value: i * 30, label: i ? hours(i * 30) : 'No target' }))

/** One goal's year: width is effort lately, dashes are what is left, the diamond is the deadline. */
function Band(p: { campaign: Campaign; weeks: Map<string, number>; events: CalendarEvent[]; thinning: boolean }) {
  const { now } = useApp()
  const c = p.campaign
  const first = `${now.date.slice(0, 4)}-01-01`
  const total = daysBetween(first, `${now.date.slice(0, 4)}-12-31`)
  const x = (d: string) => Math.min(100, Math.max(0, (daysBetween(first, d) / total) * 100))
  const target = c.weeklyTarget || Math.max(60, ...p.weeks.values())
  const start = c.startDate > first ? c.startDate : first
  const points: { week: string; minutes: number; half: number }[] = []
  for (let w = mondayOf(start); w <= now.date; w = addDays(w, 7)) {
    // Averaged with the week before, so the band swells and thins rather than jumps.
    const minutes = p.weeks.get(w) ?? 0
    const lately = (minutes + (p.weeks.get(addDays(w, -7)) ?? 0)) / 2
    points.push({ week: w, minutes, half: 1 + Math.min(1.25, lately / target) * 13 })
  }
  const at = (q: { week: string }) => x(q.week < start ? start : q.week)
  const top = points.map((q) => `${at(q)},${18 - q.half}`)
  const last = points.at(-1)
  if (last) top.push(`${x(now.date)},${18 - last.half}`)
  const bottom = points.map((q) => `${at(q)},${18 + q.half}`)
  if (last) bottom.push(`${x(now.date)},${18 + last.half}`)
  const begin = c.startDate > now.date ? c.startDate : now.date
  return (
    <div className="band" data-thin={p.thinning ? '' : undefined}>
      <svg viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true">
        {p.events.filter((e) => e.kind === 'holiday' && e.endDate >= first).map((e) => (
          <rect key={e.id} className="rest" x={x(e.startDate)} width={Math.max(0.3, x(addDays(e.endDate, 1)) - x(e.startDate))} y="0" height="36" />
        ))}
        {top.length > 1 && <polygon className="effort" points={[...top, ...bottom.reverse()].join(' ')} />}
        {c.status === 'active' && c.deadline > begin && <line className="left" x1={x(begin)} x2={x(c.deadline)} y1="18" y2="18" />}
        <line className="today" x1={x(now.date)} x2={x(now.date)} y1="0" y2="36" />
        {points.map((q) => (
          <rect key={q.week} className="hit" x={at(q)} width={100 / 52} y="0" height="36">
            <title>{`Week of ${shortDate(q.week)}: ${hours(q.minutes)}`}</title>
          </rect>
        ))}
      </svg>
      {c.deadline.slice(0, 4) === now.date.slice(0, 4) && (
        <i style={{ left: `${x(c.deadline)}%` }} title={`Deadline ${shortDate(c.deadline)}`} />
      )}
    </div>
  )
}

/** This week against its target: solid is done, pale is planned. */
export function Meter(p: { done: number; planned: number; target: number }) {
  const share = (m: number) => `${Math.min(100, (m / p.target) * 100)}%`
  return (
    <div className="meter" data-met={p.done >= p.target ? '' : undefined} aria-hidden="true">
      <i style={{ width: share(p.done + p.planned) }} />
      <b style={{ width: share(p.done) }} />
    </div>
  )
}
export const weekLine = (w: { done: number; planned: number }, target: number, when = '') =>
  `${hours(w.done)}${target ? ` of ${hours(target)}` : ''}${when}${w.planned ? `, ${hours(w.planned)} planned` : ''}`

const MOST_STEPS = 3

/** A goal as it stands this week, and what to do about it next. */
function GoalNow(p: { campaign: Campaign; activities: Activity[]; ahead: Block[]; week: { done: number; planned: number }; thinning: boolean; onOpen: () => void }) {
  const { now, open } = useApp()
  const c = p.campaign
  const place = usePlace(Array.from({ length: 7 }, (_, i) => addDays(now.date, i)))
  const next = (a: Activity) => p.ahead.find((b) => b.activityId === a.id)
  const steps = p.activities.filter((a) => a.campaignId === c.id && a.doneAt === null)
    .sort((a, b) => Number(a.kind === 'routine') - Number(b.kind === 'routine') || byDue(a, b))
  const milestone = c.milestones.find((m) => !m.done)
  const left = daysBetween(now.date, c.deadline)
  return (
    <article className="goal" aria-label={c.title}>
      <button type="button" className="goal-head" onClick={p.onOpen}>
        <h2>{c.title}</h2>
        <small data-late={left < 0 ? '' : undefined}>
          {left < 0 ? `Deadline passed ${shortDate(c.deadline)}` : `${dayLabel(c.deadline, now.date)}${left > 1 ? `, ${left} days left` : ''}`}
        </small>
        {c.weeklyTarget > 0 && <Meter {...p.week} target={c.weeklyTarget} />}
        <span>{weekLine(p.week, c.weeklyTarget, ' this week')}{p.thinning && <em>Thinning: act now</em>}</span>
        {milestone && <span>Next milestone: {milestone.text} <small>{c.milestones.filter((m) => m.done).length} of {c.milestones.length}</small></span>}
      </button>
      <ul>
        {steps.slice(0, MOST_STEPS).map((a) => {
          const at = next(a)
          return (
            <li key={a.id} className="todo" data-quiet={at ? '' : undefined}>
              <Lead activity={a} />
              <button type="button" className="todo-body" onClick={() => open(at ? { kind: 'block', id: at.id, date: at.date } : { kind: 'activity', id: a.id })}>
                <span>{a.title}</span>
                {at ? <small>{dayLabel(at.date, now.date)}, {formatTime(at.startMin)}</small> : a.dueDate && <Due date={a.dueDate} today={now.date} />}
              </button>
              {!at && (
                <button type="button" className="icon-button" aria-label={`Place ${a.title}`} title="Place in the next gap" onClick={() => void place(a)}>
                  <Icon name="place" />
                </button>
              )}
            </li>
          )
        })}
        {steps.length > MOST_STEPS && <li><button type="button" className="quiet" onClick={p.onOpen}>{steps.length - MOST_STEPS} more</button></li>}
        {!steps.length && <li><button type="button" className="quiet" onClick={p.onOpen}><Icon name="add" />Add a next step</button></li>}
      </ul>
    </article>
  )
}

function GoalCard(p: {
  campaign: Campaign
  weeks: Map<string, number>
  activities: Activity[]
  onOpen: (a: Activity) => void
  onClose: () => void
}) {
  const { run, now } = useApp()
  const tabs = useTabs() ?? []
  const c = p.campaign
  const place = usePlace(Array.from({ length: 7 }, (_, i) => addDays(now.date, i)))
  const save = (fields: Partial<Campaign>, message = `Changed ${fields.title ?? c.title}`) =>
    void run(change(message, null, (tx) => tx.patch('campaigns', c.id, fields)))
  const todos = p.activities.filter((a) => a.campaignId === c.id && a.doneAt === null)
  const recent = [...p.weeks].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 8)
  const setMilestones = (milestones: Campaign['milestones']) => save({ milestones })
  return (
    <Panel title="Goal" onClose={p.onClose}>
      <div className="form">
        <SavedText label="Name" value={c.title} required onSave={(title) => save({ title })} />
        <SavedText label="What does winning look like?" value={c.victory} lines={2} onSave={(victory) => save({ victory })} />
        <div className="pair">
          <label>Deadline<input type="date" value={c.deadline} onChange={(e) => e.target.value && save({ deadline: e.target.value })} /></label>
          <Choice label="Weekly target" value={c.weeklyTarget} options={TARGETS} onChange={(weeklyTarget) => save({ weeklyTarget })} />
        </div>
        <div>
          <h3>To-dos</h3>
          <ul className="lines">
            {todos.map((a) => (
              <li key={a.id}>
                <button type="button" className="link" onClick={() => p.onOpen(a)}>{a.title}</button>
                <button type="button" onClick={() => void place(a)} aria-label={`Place ${a.title}`} title="Place in the next gap">Place</button>
              </li>
            ))}
          </ul>
          {tabs[0] && (
            <AddLine
              label="New to-do for this goal"
              onAdd={(title) =>
                void run(change(`Added ${title}`, null, (tx) => {
                  const tab = tabs.find((t) => !t.must) ?? tabs[0]
                  return tx.add('activities', { ...newActivity(title, tab.id, false), campaignId: c.id })
                }))}
            />
          )}
        </div>
        <div>
          <h3>Milestones</h3>
          <ul className="lines">
            {c.milestones.map((m) => (
              <li key={m.id}>
                <label className="tick">
                  <input type="checkbox" checked={m.done} onChange={() => setMilestones(c.milestones.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x)))} />
                  {m.text}
                </label>
                <button type="button" aria-label={`Remove ${m.text}`} className="icon-button" onClick={() => setMilestones(c.milestones.filter((x) => x.id !== m.id))}><Icon name="close" /></button>
              </li>
            ))}
          </ul>
          <AddLine label="New milestone" onAdd={(text) => setMilestones([...c.milestones, { id: crypto.randomUUID(), text, done: false }])} />
        </div>
        {recent.length > 0 && (
          <details className="more">
            <summary>Hours by week</summary>
            <table className="figures">
              <tbody>{recent.map(([w, m]) => <tr key={w}><th scope="row">Week of {shortDate(w)}</th><td>{hours(m)}</td></tr>)}</tbody>
            </table>
          </details>
        )}
        <div className="pair">
          <button type="button" className="primary" onClick={() => { p.onClose(); save({ status: 'won', closedOn: now.date }, `Achieved ${c.title}`) }}>Mark achieved</button>
          <button type="button" onClick={() => { p.onClose(); save({ status: 'retired', closedOn: now.date }, `Retired ${c.title}`) }}>Retire</button>
        </div>
        <div className="card-foot">
          <span />
          <DeleteButton what="goal" onDelete={() => { p.onClose(); void run(change(`Deleted ${c.title}`, null, (tx) => tx.remove('campaigns', c.id))) }} />
        </div>
      </div>
    </Panel>
  )
}

const NONE: Block[] = []

export function Goals({ view }: { view: string }) {
  const { run, now, open: openCard } = useApp()
  const saved = useRows('campaigns')
  const campaigns = saved ?? []
  const activities = useRows('activities') ?? []
  const events = useRows('events') ?? []
  const blocks = useLiveQuery(() => db.blocks.filter((b) => b.done && b.deletedAt === null).toArray(), []) ?? NONE
  const monday = mondayOf(now.date)
  const days = useDays(monday, addDays(now.date, 7))
  const [openId, setOpen] = useState<string | null>(view || null)
  // A search result can point at one goal.
  useEffect(() => setOpen(view || null), [view])
  const active = campaigns.filter((c) => c.status === 'active').sort((a, b) => a.deadline.localeCompare(b.deadline))
    .map((campaign) => {
      const weeks = weeklyMinutes(campaign, activities, blocks)
      return { campaign, weeks, thinning: isThinning(campaign, weeks, now.date) }
    })
  const won = campaigns.filter((c) => c.status === 'won').sort((a, b) => b.closedOn!.localeCompare(a.closedOn!))
  const open = active.find((g) => g.campaign.id === openId)
  const all = days.flatMap((d) => d.blocks)
  const thisWeek = all.filter((b) => b.date <= addDays(monday, 6))
  const ahead = all.filter((b) => !b.done && (b.date > now.date || (b.date === now.date && endOf(b) > now.minute)))
  return (
    <>
      <Bar title="Goals">
        <nav aria-label="Goals"><a className="bar-link" href="#review">Weekly review</a></nav>
      </Bar>
      <main className="page goals">
        {saved && !active.length && <p className="empty">A goal gathers hours from the blocks you finish. Name one to start.</p>}
        {active.map((g) => (
          <GoalNow
            key={g.campaign.id} {...g} activities={activities} ahead={ahead}
            week={progress(g.campaign, activities, thisWeek, now)} onOpen={() => setOpen(g.campaign.id)}
          />
        ))}
        {saved && (active.length < MOST ? (
          <AddLine
            label="Name a new goal"
            onAdd={(title) =>
              void run(change(`Added ${title}`, null, async (tx) => {
                const id = await tx.add('campaigns', {
                  title, victory: '', startDate: now.date, deadline: addDays(now.date, 90),
                  milestones: [], weeklyTarget: 0, status: 'active', closedOn: null,
                })
                setOpen(id)
              }))}
          />
        ) : <p className="key">Five goals is the most at once. Achieve or retire one to start another.</p>)}
        {active.length > 0 && (
          <section aria-label="The year">
            <h2>The year</h2>
            <div className="months" aria-hidden="true"><span>Jan</span><span>Apr</span><span>Jul</span><span>Oct</span></div>
            {active.map((g) => (
              <button key={g.campaign.id} type="button" className="campaign" aria-label={`${g.campaign.title}, hours by week`} onClick={() => setOpen(g.campaign.id)}>
                <small>{g.campaign.title}</small>
                <Band {...g} events={events} />
              </button>
            ))}
            <p className="key">Width is hours put in lately. Dashes are what is left. The diamond is the deadline. Shaded: holiday.</p>
          </section>
        )}
        {won.length > 0 && (
          <section className="gestae" aria-label="Achieved">
            <h2>Achieved</h2>
            <ul>
              {won.map((c) => (
                <li key={c.id}>
                  <b>{c.title}</b>{c.victory && <span>{c.victory}</span>}
                  <small>{record(c, weeklyMinutes(c, activities, blocks))}, {shortDate(c.closedOn!)} {c.closedOn!.slice(0, 4)}</small>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      {open && (
        <GoalCard
          key={open.campaign.id}
          campaign={open.campaign}
          weeks={open.weeks}
          activities={activities}
          onOpen={(a) => { setOpen(null); openCard({ kind: 'activity', id: a.id }) }}
          onClose={() => { setOpen(null); if (view) location.hash = 'goals' }}
        />
      )}
    </>
  )
}
