import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { isThinning, weeklyMinutes } from '../../shared/campaigns'
import type { Activity, Block, CalendarEvent, Campaign } from '../../shared/records'
import { addDays, DAY_END, daysBetween, formatLength, mondayOf, shortDate } from '../../shared/time'
import { placeEarliest } from '../data/blocks'
import { db } from '../data/db'
import { change } from '../data/store'
import { ActivityCard, newActivity } from '../hodie/ActivityCard'
import { useApp, useRows, useTabs } from '../ui/app'
import { AddLine, Choice, DeleteButton, Panel, SavedText } from '../ui/fields'

const MOST = 5
const hours = (m: number) => (m ? formatLength(m) : '0h')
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

function CampaignPanel(p: {
  campaign: Campaign
  weeks: Map<string, number>
  activities: Activity[]
  onOpen: (a: Activity) => void
  onClose: () => void
}) {
  const { run, now } = useApp()
  const tabs = useTabs() ?? []
  const c = p.campaign
  const save = (fields: Partial<Campaign>, message = `Changed ${fields.title ?? c.title}`) =>
    void run(change(message, null, (tx) => tx.patch('campaigns', c.id, fields)))
  const todos = p.activities.filter((a) => a.campaignId === c.id && a.doneAt === null)
  const recent = [...p.weeks].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 8)
  const setMilestones = (milestones: Campaign['milestones']) => save({ milestones })
  return (
    <Panel title="Campaign" onClose={p.onClose}>
      <div className="form">
        <SavedText label="Name" value={c.title} required onSave={(title) => save({ title })} />
        <SavedText label="Victory: what does winning look like?" value={c.victory} lines={2} onSave={(victory) => save({ victory })} />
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
                <button type="button" onClick={() => void run(placeEarliest(a, now.date, now.minute, DAY_END))} aria-label={`Pencil ${a.title} in today`}>Pencil in</button>
              </li>
            ))}
          </ul>
          {tabs[0] && (
            <AddLine
              label="New to-do for this campaign"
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
                <button type="button" aria-label={`Remove ${m.text}`} onClick={() => setMilestones(c.milestones.filter((x) => x.id !== m.id))}>×</button>
              </li>
            ))}
          </ul>
          <AddLine label="New milestone" onAdd={(text) => setMilestones([...c.milestones, { id: crypto.randomUUID(), text, done: false }])} />
        </div>
        {recent.length > 0 && (
          <table className="figures">
            <caption>Hours by week</caption>
            <tbody>{recent.map(([w, m]) => <tr key={w}><th scope="row">Week of {shortDate(w)}</th><td>{hours(m)}</td></tr>)}</tbody>
          </table>
        )}
        <div className="pair">
          <button type="button" className="primary" onClick={() => { p.onClose(); save({ status: 'won', closedOn: now.date }, `Won ${c.title}`) }}>Declare victory</button>
          <button type="button" onClick={() => { p.onClose(); save({ status: 'retired', closedOn: now.date }, `Retired ${c.title}`) }}>Retire</button>
        </div>
        <DeleteButton what="campaign" onDelete={() => { p.onClose(); void run(change(`Deleted ${c.title}`, null, (tx) => tx.remove('campaigns', c.id))) }} />
      </div>
    </Panel>
  )
}

const NONE: Block[] = []

export function Expeditiones() {
  const { run, now } = useApp()
  const campaigns = useRows('campaigns') ?? []
  const activities = useRows('activities') ?? []
  const events = useRows('events') ?? []
  const blocks = useLiveQuery(() => db.blocks.filter((b) => b.done && b.deletedAt === null).toArray(), []) ?? NONE
  const [openId, setOpen] = useState<string | null>(null)
  const [activityId, setActivity] = useState<string | null>(null)
  const active = campaigns.filter((c) => c.status === 'active').sort((a, b) => a.deadline.localeCompare(b.deadline))
  const won = campaigns.filter((c) => c.status === 'won').sort((a, b) => b.closedOn!.localeCompare(a.closedOn!))
  const open = active.find((c) => c.id === openId)
  const activity = activities.find((a) => a.id === activityId)
  return (
    <>
      <header className="bar"><h1>Expeditiones</h1></header>
      <main data-panel={open || activity ? '' : undefined}>
        <div>
          {active.length > 0 && (
            <div className="months" aria-hidden="true"><span>Jan</span><span>Apr</span><span>Jul</span><span>Oct</span></div>
          )}
          {active.map((c) => {
            const weeks = weeklyMinutes(c, activities, blocks)
            const thinning = isThinning(c, weeks, now.date)
            return (
              <button key={c.id} type="button" className="campaign" onClick={() => { setActivity(null); setOpen(c.id) }}>
                <span className="campaign-head">
                  <b>{c.title}</b>
                  <small>
                    {hours(weeks.get(mondayOf(now.date)) ?? 0)}{c.weeklyTarget > 0 && ` of ${hours(c.weeklyTarget)}`} this week
                    {thinning && <em> · thinning: act now</em>} · due {shortDate(c.deadline)}
                  </small>
                </span>
                <Band campaign={c} weeks={weeks} events={events} thinning={thinning} />
              </button>
            )
          })}
          {active.length > 0 && <p className="key">Width is hours put in lately. Dashes are what is left. The diamond is the deadline. Shaded: holiday.</p>}
          {active.length < MOST ? (
            <AddLine
              label="Name a new campaign"
              onAdd={(title) =>
                void run(change(`Added ${title}`, null, async (tx) => {
                  const id = await tx.add('campaigns', {
                    title, victory: '', startDate: now.date, deadline: addDays(now.date, 90),
                    milestones: [], weeklyTarget: 0, status: 'active', closedOn: null,
                  })
                  setOpen(id)
                }))}
            />
          ) : <p>Five campaigns is the most at once. Win or retire one to start another.</p>}
          {won.length > 0 && (
            <section className="gestae">
              <h2>Res Gestae</h2>
              <ul>{won.map((c) => <li key={c.id}><b>{c.title}</b>{c.victory && ` ${c.victory}`} <small>{shortDate(c.closedOn!)} {c.closedOn!.slice(0, 4)}</small></li>)}</ul>
            </section>
          )}
        </div>
        <aside>
          {activity ? <ActivityCard key={activity.id} activity={activity} onClose={() => setActivity(null)} />
            : open && (
              <CampaignPanel
                key={open.id}
                campaign={open}
                weeks={weeklyMinutes(open, activities, blocks)}
                activities={activities}
                onOpen={(a) => setActivity(a.id)}
                onClose={() => setOpen(null)}
              />
            )}
        </aside>
      </main>
    </>
  )
}
