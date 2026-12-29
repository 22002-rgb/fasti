import { useState } from 'react'
import type { Cycle, CycleItem, PlanItem, Template } from '../../shared/records'
import { addDays, DAY_END, DAY_NAMES, DAY_START, formatLength, formatTime, mondayOf, shortDate, SNAP } from '../../shared/time'
import { cycleWeek, isPattern, seriesOf } from '../../shared/ordo'
import { stopRepeat } from '../data/blocks'
import { change } from '../data/store'
import { useApp, useRows } from '../ui/app'
import { AddLine, Choice, DeleteButton, InkField, LengthField, Panel, SavedText } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { repeatLabel } from '../ui/repeats'
import { Bar } from '../ui/Shell'
import { overlaps } from '../../shared/layout'

const id = () => crypto.randomUUID()
const STARTS = Array.from({ length: (DAY_END - DAY_START) / SNAP }, (_, i) => DAY_START + i * SNAP)

type Fields = Omit<PlanItem, 'id' | 'activityId'>
/** Adds a line to a plan, or changes one. */
function ItemForm(p: { item?: PlanItem; ink: boolean; taken: PlanItem[]; onSave: (i: Fields) => void; onRemove?: () => void; onClose: () => void }) {
  const [item, setItem] = useState<Fields>(() => p.item ?? { label: '', startMin: 9 * 60, lengthMin: 60, ink: p.ink })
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
        <Choice label="Starts" value={item.startMin} options={STARTS.map((m) => ({ value: m, label: formatTime(m) }))} onChange={(startMin) => setItem({ ...item, startMin })} />
        <LengthField value={item.lengthMin} onChange={(lengthMin) => setItem({ ...item, lengthMin })} />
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
  // Lines ended by an "all from now" change stay on record for past days but are not listed.
  const current = c.items.filter((i) => i.until === null || i.until >= now.date)
  return (
    <section className="box" aria-label={c.name}>
      <div className="grid-form">
        <SavedText label="Name" value={c.name} required onSave={(name) => save({ name })} />
        <Choice
          label="Repeats every"
          value={c.weeks}
          options={[1, 2, 3, 4].map((n) => ({ value: n, label: n === 1 ? 'week' : `${n} weeks` }))}
          onChange={(weeks) => save({ weeks })}
        />
        <label>Starts<input type="date" value={c.startDate} max={c.endDate} onChange={(e) => e.target.value && save({ startDate: e.target.value })} /></label>
        <label>Ends<input type="date" value={c.endDate} min={c.startDate} max="2099-12-30" onChange={(e) => e.target.value && save({ endDate: e.target.value })} /></label>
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

/** Blocks set to repeat on their own, one line each. */
function Singles({ cycles }: { cycles: Cycle[] }) {
  const { run, now } = useApp()
  const rows = cycles.flatMap((cycle) => {
    const live = cycle.items.filter((i) => i.until === null || i.until >= now.date)
    const seen = new Set<string>()
    return live.flatMap((i) => {
      if (seen.has(i.id)) return []
      const lines = seriesOf(cycle, i)
      for (const l of lines) seen.add(l.id)
      return [{ cycle, lines }]
    })
  })
  if (!rows.length) return <p className="key">Any block can repeat: open it and choose Repeat.</p>
  return (
    <ul className="lines box">
      {rows.map(({ cycle, lines: [first, ...rest] }) => (
        <li key={first.id}>
          <span>
            {first.label}{' '}
            <small>
              {repeatLabel({ weeks: cycle.weeks, days: [first, ...rest].map((l) => l.weekday).sort((a, b) => a - b) })} at {formatTime(first.startMin)}
              {first.until && `, until ${shortDate(first.until)}`}
            </small>
          </span>
          <button type="button" aria-label={`Stop ${first.label}`} onClick={() => void run(stopRepeat(cycle, [first, ...rest], now.date))}>Stop</button>
        </li>
      ))}
    </ul>
  )
}

function TemplateCard({ template: t }: { template: Template }) {
  const { run } = useApp()
  const save = (fields: Partial<Template>) =>
    void run(change(`Changed ${fields.name ?? t.name}`, null, (tx) => tx.patch('templates', t.id, fields)))
  return (
    <section className="box" aria-label={t.name}>
      <SavedText label="Day template" value={t.name} required onSave={(name) => save({ name })} />
      <Items name={t.name} ink={false} items={t.items} onChange={(items, added) => save({ items: added ? [...items, added] : items })} />
      <DeleteButton what="template" onDelete={() => void run(change(`Deleted ${t.name}`, null, (tx) => tx.remove('templates', t.id)))} />
    </section>
  )
}

export function Patterns() {
  const { run, now } = useApp()
  const cycles = useRows('cycles') ?? []
  const templates = useRows('templates') ?? []
  return (
    <>
      <Bar title="Repeats" />
      <main className="page">
        <h2>Repeating blocks</h2>
        <Singles cycles={cycles.filter((c) => !isPattern(c))} />
        <h2>Semester patterns</h2>
        {cycles.filter(isPattern).map((c) => <CycleCard key={c.id} cycle={c} templates={templates} />)}
        <AddLine
          label="Name a new pattern, such as Semester 1"
          onAdd={(name) =>
            void run(change(`Added ${name}`, null, (tx) =>
              tx.add('cycles', { name, weeks: 1, startDate: mondayOf(now.date), endDate: addDays(mondayOf(now.date), 7 * 13 - 1), items: [], templates: {} })))}
        />
        <h2>Day templates</h2>
        {templates.map((t) => <TemplateCard key={t.id} template={t} />)}
        <AddLine
          label="Name a new day template"
          onAdd={(name) => void run(change(`Added ${name}`, null, (tx) => tx.add('templates', { name, items: [] })))}
        />
      </main>
    </>
  )
}
