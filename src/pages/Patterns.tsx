import { useRef, useState } from 'react'
import type { Cycle, CycleItem, PlanItem, Template } from '../../shared/records'
import { addDays, DAY_END, DAY_NAMES, formatLength, formatTime, mondayOf, SNAP } from '../../shared/time'
import { cycleWeek, FOREVER, isPattern, seriesOf } from '../../shared/ordo'
import { applyTemplate, editSeries, type SeriesFields, stopRepeat } from '../data/blocks'
import { change } from '../data/store'
import { useApp, useRows } from '../ui/app'
import { AddLine, DeleteButton, InkField, Panel, SavedText } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'
import { DayBox, LengthBox, RepeatBox, TimeBox } from '../ui/typed'
import { endOf, nearestFit, overlaps } from '../../shared/layout'

const id = () => crypto.randomUUID()

type Fields = Omit<PlanItem, 'id' | 'activityId'>
/** Adds a line to a plan, or changes one. */
function ItemForm(p: { item?: PlanItem; ink: boolean; taken: PlanItem[]; onSave: (i: Fields) => void; onRemove?: () => void; onClose: () => void }) {
  const [item, setItem] = useState<Fields>(() => p.item ?? {
    label: '', lengthMin: SNAP, ink: p.ink,
    // Carries on from what is already there.
    startMin: nearestFit(p.taken, Math.max(9 * 60, ...p.taken.map(endOf)), SNAP) ?? 9 * 60,
  })
  const clash = p.taken.find((t) => t.id !== p.item?.id && overlaps(t, item))
  const late = item.startMin + item.lengthMin > DAY_END
  return (
    <Panel title={p.item ? p.item.label : 'Add a block'} onClose={p.onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (clash || late || !item.label.trim()) return
          const { startMin, lengthMin, ink } = item
          p.onSave({ startMin, lengthMin, ink, label: item.label.trim() })
          p.onClose()
        }}
      >
        <label>
          Label
          <input autoFocus required maxLength={120} autoComplete="off" value={item.label} onChange={(e) => setItem({ ...item, label: e.target.value })} />
        </label>
        <div className="pair">
          <TimeBox live value={item.startMin} onChange={(startMin) => setItem((i) => ({ ...i, startMin }))} />
          <LengthBox live value={item.lengthMin} onChange={(lengthMin) => setItem((i) => ({ ...i, lengthMin }))} />
        </div>
        <InkField name="plan-ink" ink={item.ink} onChange={(ink) => setItem({ ...item, ink })} />
        {clash && <p role="alert">{clash.label} is already there.</p>}
        {late && <p role="alert">That runs past the end of the day, 5am.</p>}
        <div className="card-foot">
          <button type="submit" className="primary" disabled={!!clash || late}>{p.item ? 'Save' : 'Add'}</button>
          {p.onRemove && <button type="button" onClick={() => { p.onRemove!(); p.onClose() }}><Icon name="trash" />Delete</button>}
        </div>
      </form>
    </Panel>
  )
}

/** One day of a plan. Each block opens to change it. */
function Items<T extends PlanItem>(p: { name: string; items: T[]; also?: PlanItem[]; ink: boolean; onChange: (items: T[], added?: PlanItem) => void }) {
  const [open, setOpen] = useState<T | 'new' | null>(null)
  const item = open === 'new' ? undefined : (open ?? undefined)
  return (
    <>
      <ul className="plan-items">
        {[...p.items].sort((a, b) => a.startMin - b.startMin).map((i) => (
          <li key={i.id}>
            <button type="button" className="link" data-ink={i.ink ? '' : undefined} onClick={() => setOpen(i)}>
              {i.label}<small>{formatTime(i.startMin)} · {formatLength(i.lengthMin)}</small>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="quiet" aria-label={`Add to ${p.name}`} onClick={() => setOpen('new')}><Icon name="add" />Add</button>
      {open && (
        <ItemForm
          item={item}
          ink={p.ink}
          taken={[...p.items, ...(p.also ?? [])]}
          onClose={() => setOpen(null)}
          onSave={(fields) => item
            ? p.onChange(p.items.map((i) => (i.id === item.id ? { ...i, ...fields } : i)))
            : p.onChange(p.items, { ...fields, id: id(), activityId: null })}
          onRemove={item && (() => p.onChange(p.items.filter((i) => i.id !== item.id)))}
        />
      )}
    </>
  )
}

function CycleCard({ cycle: c, templates }: { cycle: Cycle; templates: Template[] }) {
  const { run, now } = useApp()
  const [chosen, setWeek] = useState(0)
  const week = Math.min(chosen, c.weeks - 1)
  const save = (fields: Partial<Cycle>) =>
    void run(change(`Changed ${fields.name ?? c.name}`, null, (tx) => tx.patch('cycles', c.id, fields)))
  // Lines ended by a lasting change stay on record for past days but are not listed.
  const current = c.items.filter((i) => i.until === null || i.until >= now.date)
  return (
    <section className="box" aria-label={c.name}>
      <div className="grid-form">
        <SavedText label="Name" value={c.name} required onSave={(name) => save({ name })} />
        <RepeatBox hint="such as every 2 weeks" value={{ weeks: c.weeks, days: null }} onChange={(r) => r && save({ weeks: r.weeks })} />
        <DayBox past label="Starts" value={c.startDate} onChange={(d) => d && d <= c.endDate && save({ startDate: d })} />
        <DayBox label="Ends" value={c.endDate} onChange={(d) => d && d >= c.startDate && d < FOREVER && save({ endDate: d })} />
      </div>
      {c.weeks > 1 && (
        <div className="chips" role="group" aria-label="Week">
          {Array.from({ length: c.weeks }, (_, w) => (
            <button key={w} type="button" aria-pressed={week === w} onClick={() => setWeek(w)}>
              Week {'ABCD'[w]}{cycleWeek(c, now.date) === w && ', this week'}
            </button>
          ))}
        </div>
      )}
      <div className="week-grid">
        {DAY_NAMES.map((name, day) => {
          const key = `${week}-${day}`
          const here = (i: CycleItem) => i.week === week && i.weekday === day
          const template = templates.find((t) => t.id === c.templates[key])
          return (
            <div key={key}>
              <h4>{name}</h4>
              <Items
                name={c.weeks > 1 ? `week ${'ABCD'[week]} ${name}` : name}
                ink
                items={current.filter(here)}
                also={template?.items}
                onChange={(items, added) => {
                  const kept = new Map(items.map((i) => [i.id, i]))
                  save({ items: [
                    ...c.items.flatMap((i) => (current.includes(i) && here(i) ? kept.get(i.id) ?? [] : [i])),
                    ...(added ? [{ ...added, week, weekday: day, from: null, until: null } satisfies CycleItem] : []),
                  ] })
                }}
              />
              {templates.length > 0 && (
                <select
                  aria-label={`Template for week ${'ABCD'[week]} ${name}`}
                  value={template?.id ?? ''}
                  onChange={(e) => {
                    const { [key]: _, ...rest } = c.templates
                    save({ templates: e.target.value ? { ...rest, [key]: e.target.value } : rest })
                  }}
                >
                  <option value="">No template</option>
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              )}
            </div>
          )
        })}
      </div>
      <DeleteButton what="pattern" onDelete={() => void run(change(`Deleted ${c.name}`, null, (tx) => tx.remove('cycles', c.id)))} />
    </section>
  )
}

/** One repeat, changed where it stands: its time, its length, and the days it falls on. From today on. */
function Series({ cycle, lines }: { cycle: Cycle; lines: CycleItem[] }) {
  const { run, now } = useApp()
  const [first] = lines
  const days = lines.map((l) => l.weekday).sort((a, b) => a - b)
  const latest = useRef({ cycle, lines })
  latest.current = { cycle, lines }
  const queue = useRef(Promise.resolve())
  // Each change replaces the repeat from today on, so a quick second one waits to see the first.
  const save = (fields: Partial<SeriesFields>) => {
    queue.current = queue.current.then(async () => {
      const { cycle: c, lines: l } = latest.current
      const { startMin, lengthMin, until } = l[0]
      const saved = await run(editSeries(c, l, { startMin, lengthMin, until, weeks: c.weeks, days: l.map((x) => x.weekday).sort(), ...fields }, now.date))
      for (let i = 0; saved && i < 50 && latest.current.cycle.id === c.id; i++) await new Promise((ok) => setTimeout(ok, 20))
    })
  }
  return (
    <li className="series" aria-label={first.label}>
      <b data-ink={first.ink ? '' : undefined}>{first.label}</b>
      <div className="weekdays" role="group" aria-label={`Days of ${first.label}`}>
        {DAY_NAMES.map((name, d) => (
          <button
            key={name} type="button" aria-label={name} aria-pressed={days.includes(d)} disabled={days.length === 1 && days[0] === d}
            onClick={() => save({ days: days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b) })}
          >{name[0]}</button>
        ))}
      </div>
      <TimeBox label={`Start of ${first.label}`} hideLabel value={first.startMin} onChange={(startMin) => save({ startMin, lengthMin: Math.min(first.lengthMin, DAY_END - startMin) })} />
      <LengthBox label={`Length of ${first.label}`} hideLabel value={first.lengthMin} onChange={(l) => save({ lengthMin: Math.min(l, DAY_END - first.startMin) })} />
      <RepeatBox
        label={`How often ${first.label} repeats`} hideLabel hint="such as every 2 weeks" value={{ weeks: cycle.weeks, days: null }}
        onChange={(r) => (r ? save({ weeks: r.weeks, days: r.days ?? days }) : void run(stopRepeat(cycle, lines, now.date)))}
      />
      <DayBox label={`Last day of ${first.label}`} hideLabel optional placeholder="No end" value={first.until} onChange={(until) => save({ until })} />
      <button type="button" className="icon-button" aria-label={`Stop ${first.label}`} title="Stop repeating" onClick={() => void run(stopRepeat(cycle, lines, now.date))}><Icon name="trash" /></button>
    </li>
  )
}

/** Blocks set to repeat on their own, by time of day. */
function Repeating({ cycles }: { cycles: Cycle[] }) {
  const { now, add } = useApp()
  const rows = cycles.flatMap((cycle) => {
    const live = cycle.items.filter((i) => i.until === null || i.until >= now.date)
    const seen = new Set<string>()
    return live.flatMap((i) => {
      if (seen.has(i.id)) return []
      const lines = seriesOf(cycle, i)
      for (const l of lines) seen.add(l.id)
      return [{ cycle, lines }]
    })
  }).sort((a, b) => a.lines[0].startMin - b.lines[0].startMin || a.lines[0].label.localeCompare(b.lines[0].label))
  // Named by what it is, so the box being typed in stays put when a change replaces the repeat.
  const seen = new Map<string, number>()
  const keyOf = (name: string) => {
    seen.set(name, (seen.get(name) ?? 0) + 1)
    return `${name} ${seen.get(name)}`
  }
  return (
    <>
      {rows.length > 0 && (
        <ul className="all-series box">
          <li className="series head" aria-hidden="true"><span>What</span><span>Days</span><span>Starts</span><span>Length</span><span>How often</span><span>Until</span><span /></li>
          {rows.map((r) => <Series key={keyOf(r.lines[0].label)} {...r} />)}
        </ul>
      )}
      {!rows.length && <p className="empty">Nothing repeats yet.</p>}
      <button type="button" className="add-row" onClick={() => add({ repeat: true })}><Icon name="add" />Add a repeating block</button>
    </>
  )
}

function TemplateCard({ template: t }: { template: Template }) {
  const { run, now, goDay } = useApp()
  const [date, setDate] = useState<string>(addDays(now.date, 1))
  const save = (fields: Partial<Template>) =>
    void run(change(`Changed ${fields.name ?? t.name}`, null, (tx) => tx.patch('templates', t.id, fields)))
  const total = t.items.reduce((n, i) => n + i.lengthMin, 0)
  return (
    <section className="box template" aria-label={t.name}>
      <SavedText label="Name" hideLabel value={t.name} required onSave={(name) => save({ name })} />
      {total > 0 && <p className="key">{t.items.length} {t.items.length === 1 ? 'block' : 'blocks'}, {formatLength(total)}</p>}
      <Items name={t.name} ink={false} items={t.items} onChange={(items, added) => save({ items: added ? [...items, added] : items })} />
      <div className="use">
        <DayBox live label="Use on" value={date} onChange={(d) => d && setDate(d)} />
        <button
          type="button" className="primary" disabled={!t.items.length}
          onClick={() => void run(applyTemplate(t.name, t.items, date), { label: 'Show', run: () => goDay(date) })}
        >Use</button>
      </div>
      <DeleteButton what="template" onDelete={() => void run(change(`Deleted ${t.name}`, null, (tx) => tx.remove('templates', t.id)))} />
    </section>
  )
}

const TABS = [['', 'Repeating'], ['days', 'Day templates'], ['semester', 'Semester']] as const

export function Patterns({ view }: { view: string }) {
  const { run, now } = useApp()
  const cycles = useRows('cycles')
  const templates = useRows('templates')
  if (!cycles || !templates) return null
  const tab = TABS.find(([id]) => id === view)?.[0] ?? ''
  return (
    <>
      <Bar title="Repeats">
        <nav className="filter" aria-label="Kinds of repeat">
          {TABS.map(([id, name]) => <a key={id} href={`#patterns${id && `/${id}`}`} aria-current={tab === id ? 'page' : undefined}>{name}</a>)}
        </nav>
      </Bar>
      <main className="page patterns">
        {tab === '' && <Repeating cycles={cycles.filter((c) => !isPattern(c))} />}
        {tab === 'days' && (
          <>
            <div className="templates">{templates.map((t) => <TemplateCard key={t.id} template={t} />)}</div>
            {!templates.length && <p className="empty">A template is a whole day laid out once, ready to use on any date.</p>}
            <AddLine
              label="Name a new day template"
              onAdd={(name) => void run(change(`Added ${name}`, null, (tx) => tx.add('templates', { name, items: [] })))}
            />
          </>
        )}
        {tab === 'semester' && (
          <>
            {cycles.filter(isPattern).map((c) => <CycleCard key={c.id} cycle={c} templates={templates} />)}
            <AddLine
              label="Name a new pattern, such as Semester 1"
              onAdd={(name) =>
                void run(change(`Added ${name}`, null, (tx) =>
                  tx.add('cycles', { name, weeks: 1, startDate: mondayOf(now.date), endDate: addDays(mondayOf(now.date), 7 * 13 - 1), items: [], templates: {} })))}
            />
          </>
        )}
      </main>
    </>
  )
}
