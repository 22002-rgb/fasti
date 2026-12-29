import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { goalText } from '../../shared/activities'
import { isThinning, progress, record, weeklyMinutes } from '../../shared/campaigns'
import type { Block, CalendarEvent, Campaign } from '../../shared/records'
import { addDays, daysBetween, formatLength, mondayOf, shortDate } from '../../shared/time'
import { useDays } from '../calendar/useDays'
import { Linked } from '../cards/Pad'
import { db } from '../data/db'
import { change } from '../data/store'
import { useApp, useRows } from '../ui/app'
import { DeleteButton } from '../ui/fields'
import { Bar } from '../ui/Shell'
import { DayBox, TargetBox } from '../ui/typed'

const MOST = 5
const hours = (m: number) => (m ? formatLength(m) : '0h')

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

/** A goal as it stands. Pressing it shows what it is, and nothing here can change it. */
function GoalNow(p: { campaign: Campaign; week: { done: number; planned: number }; thinning: boolean; open: boolean; onToggle: () => void }) {
  const { now } = useApp()
  const c = p.campaign
  const left = daysBetween(now.date, c.deadline)
  const text = goalText(c)
  return (
    <article className="goal" aria-label={c.title}>
      <button type="button" className="goal-head" aria-expanded={p.open} onClick={p.onToggle}>
        <h2>{c.title}</h2>
        <small>{weekLine(p.week, c.weeklyTarget, ' this week')}{p.thinning && <em>Thinning: act now</em>}</small>
        {c.weeklyTarget > 0 && <Meter {...p.week} target={c.weeklyTarget} />}
      </button>
      {p.open && (
        <dl>
          <div className="about"><dt>Description</dt><dd>{text ? <Linked text={text} /> : 'None yet'}</dd></div>
          <div>
            <dt>Deadline</dt>
            <dd data-late={left < 0 ? '' : undefined}>{fullDate(c.deadline)}<small>{left < 0 ? 'Passed' : left === 0 ? 'Today' : `${left} ${left === 1 ? 'day' : 'days'} left`}</small></dd>
          </div>
          <div><dt>Weekly target</dt><dd>{c.weeklyTarget ? hours(c.weeklyTarget) : 'None'}</dd></div>
        </dl>
      )}
    </article>
  )
}
const fullDate = (d: string) => `${shortDate(d)} ${d.slice(0, 4)}`

const NONE: Block[] = []

export function Goals({ view }: { view: string }) {
  const { now } = useApp()
  const saved = useRows('campaigns')
  const campaigns = saved ?? []
  const activities = useRows('activities') ?? []
  const events = useRows('events') ?? []
  const blocks = useLiveQuery(() => db.blocks.filter((b) => b.done && b.deletedAt === null).toArray(), []) ?? NONE
  const monday = mondayOf(now.date)
  const thisWeek = useDays(monday, addDays(monday, 6)).flatMap((d) => d.blocks)
  const [openId, setOpen] = useState<string | null>(view || null)
  // A search result can point at one goal.
  useEffect(() => setOpen(view || null), [view])
  if (!saved) return null
  const active = campaigns.filter((c) => c.status === 'active').sort((a, b) => a.deadline.localeCompare(b.deadline))
  if (view.split('/')[0] === 'edit') return <EditGoals goals={active} />
  const rows = active.map((campaign) => {
    const weeks = weeklyMinutes(campaign, activities, blocks)
    return { campaign, weeks, thinning: isThinning(campaign, weeks, now.date) }
  })
  const won = campaigns.filter((c) => c.status === 'won').sort((a, b) => b.closedOn!.localeCompare(a.closedOn!))
  return (
    <>
      <Bar title="Goals">
        <nav aria-label="Goals"><a className="bar-link" href="#goals/edit">{active.length ? 'Edit goals' : 'Set a goal'}</a></nav>
      </Bar>
      <main className="page goals">
        {!active.length && <p className="empty">A goal gathers hours from the tasks you finish for it.</p>}
        {rows.map((g) => (
          <GoalNow
            key={g.campaign.id} {...g} week={progress(g.campaign, activities, thisWeek, now)}
            open={openId === g.campaign.id} onToggle={() => setOpen(openId === g.campaign.id ? null : g.campaign.id)}
          />
        ))}
        {rows.length > 0 && (
          <section aria-label="The year">
            <h2>The year</h2>
            <div className="months" aria-hidden="true"><span>Jan</span><span>Apr</span><span>Jul</span><span>Oct</span></div>
            {rows.map((g) => (
              <div key={g.campaign.id} className="campaign">
                <small>{g.campaign.title}</small>
                <Band {...g} events={events} />
              </div>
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
                  <small>{record(c, weeklyMinutes(c, activities, blocks))}, {fullDate(c.closedOn!)}</small>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  )
}

/** The one place goals change. Nothing is kept until Save, so a change is always meant. */
function EditGoals({ goals }: { goals: Campaign[] }) {
  return (
    <>
      <Bar title="Edit goals">
        <nav aria-label="Goals"><a className="bar-link" href="#goals">Done</a></nav>
      </Bar>
      <main className="page goals">
        {goals.map((c) => <GoalForm key={`${c.id}${c.updatedAt}`} goal={c} />)}
        {goals.length < MOST ? <GoalForm key={`new${goals.length}`} />
          : <p className="key">Five goals is the most at once. Achieve or retire one to start another.</p>}
      </main>
    </>
  )
}

function GoalForm({ goal: c }: { goal?: Campaign }) {
  const { run, now } = useApp()
  const saved = { title: c?.title ?? '', victory: c ? goalText(c) : '', deadline: c?.deadline ?? addDays(now.date, 90), weeklyTarget: c?.weeklyTarget ?? 0 }
  const [draft, setDraft] = useState(saved)
  const set = (fields: Partial<typeof saved>) => setDraft((d) => ({ ...d, ...fields }))
  const changed = JSON.stringify(draft) !== JSON.stringify(saved)
  const patch = (fields: Partial<Campaign>, message: string) =>
    void run(change(message, null, (tx) => tx.patch('campaigns', c!.id, fields)))
  return (
    <form
      className="box goal-form" aria-label={c?.title ?? 'New goal'} data-keep={changed ? '' : undefined}
      onSubmit={(e) => {
        e.preventDefault()
        const fields = { ...draft, title: draft.title.trim(), victory: draft.victory.trim(), milestones: [] }
        if (!fields.title) return
        if (c) patch(fields, `Changed ${fields.title}`)
        else void run(change(`Set ${fields.title}`, null, (tx) => tx.add('campaigns', { ...fields, startDate: now.date, status: 'active', closedOn: null })))
      }}
    >
      <label>{c ? 'Goal' : 'New goal'}<input required maxLength={120} autoComplete="off" value={draft.title} onChange={(e) => set({ title: e.target.value })} /></label>
      <label>Description<textarea rows={3} maxLength={20_000} value={draft.victory} onChange={(e) => set({ victory: e.target.value })} /></label>
      <div className="pair">
        <DayBox live label="Deadline" value={draft.deadline} onChange={(d) => d && set({ deadline: d })} />
        <TargetBox live value={draft.weeklyTarget} onChange={(weeklyTarget) => set({ weeklyTarget })} />
      </div>
      <div className="card-foot">
        <button type="submit" className="primary" disabled={!changed || !draft.title.trim()}>{c ? 'Save' : 'Set goal'}</button>
        {c && (
          <span>
            <button type="button" onClick={() => patch({ status: 'won', closedOn: now.date }, `Achieved ${c.title}`)}>Mark achieved</button>
            <button type="button" onClick={() => patch({ status: 'retired', closedOn: now.date }, `Retired ${c.title}`)}>Retire</button>
            <DeleteButton what="goal" onDelete={() => void run(change(`Deleted ${c.title}`, null, (tx) => tx.remove('campaigns', c.id)))} />
          </span>
        )}
      </div>
    </form>
  )
}
