import { useState } from 'react'
import type { Cycle, CycleItem, PlanItem, Template } from '../../shared/records'
import { addDays, DAY_END, DAY_NAMES, DAY_START, formatLength, formatTime, mondayOf, SNAP } from '../../shared/time'
import { change } from '../data/store'
import { useApp, useRows } from '../ui/app'
import { AddLine, Choice, DeleteButton, InkField, LengthChoice, SavedText } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'
import { overlaps } from '../../shared/layout'

const id = () => crypto.randomUUID()
const STARTS = Array.from({ length: (DAY_END - DAY_START) / SNAP }, (_, i) => DAY_START + i * SNAP)

function ItemForm(p: { ink: boolean; taken: PlanItem[]; onAdd: (i: PlanItem) => void; onClose: () => void }) {
  const [item, setItem] = useState({ label: '', startMin: 9 * 60, lengthMin: 60, ink: p.ink })
  const clash = p.taken.find((t) => overlaps(t, item))
  const late = item.startMin + item.lengthMin > DAY_END
  return (
    <form
      className="item-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (clash || late || !item.label.trim()) return
        p.onAdd({ ...item, label: item.label.trim(), id: id(), activityId: null })
        p.onClose()
      }}
    >
      <label>
        Label
        <input autoFocus required maxLength={120} autoComplete="off" value={item.label} onChange={(e) => setItem({ ...item, label: e.target.value })} />
      </label>
      <div className="pair">
        <Choice label="Starts" value={item.startMin} options={STARTS.map((m) => ({ value: m, label: formatTime(m) }))} onChange={(startMin) => setItem({ ...item, startMin })} />
        <LengthChoice value={item.lengthMin} onChange={(lengthMin) => setItem({ ...item, lengthMin })} />
      </div>
      <InkField name="plan-ink" ink={item.ink} onChange={(ink) => setItem({ ...item, ink })} />
      {clash && <p role="alert">{clash.label} is already there.</p>}
      {late && <p role="alert">That runs past the end of the day, 5am.</p>}
      <div className="pair">
        <button type="submit" className="primary" disabled={!!clash || late}>Add</button>
        <button type="button" onClick={p.onClose}>Cancel</button>
      </div>
    </form>
  )
}

function Items(p: { items: PlanItem[]; onRemove: (id: string) => void }) {
  return (
    <ul className="lines">
      {[...p.items].sort((a, b) => a.startMin - b.startMin).map((i) => (
        <li key={i.id}>
          <span>{i.label} <small>{formatTime(i.startMin)} · {formatLength(i.lengthMin)}</small></span>
          <button type="button" aria-label={`Remove ${i.label}`} className="icon-button" onClick={() => p.onRemove(i.id)}><Icon name="close" /></button>
        </li>
      ))}
    </ul>
  )
}

function CycleCard({ cycle: c, templates }: { cycle: Cycle; templates: Template[] }) {
  const { run, now } = useApp()
  const [adding, setAdding] = useState<string | null>(null)
  const save = (fields: Partial<Cycle>) =>
    void run(change(`Changed ${fields.name ?? c.name}`, null, (tx) => tx.patch('cycles', c.id, fields)))
  // Items ended by an "all from now" change stay on record for past days but are not listed.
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
        <label>Ends<input type="date" value={c.endDate} min={c.startDate} onChange={(e) => e.target.value && save({ endDate: e.target.value })} /></label>
      </div>
      {Array.from({ length: c.weeks }, (_, week) => (
        <div key={week}>
          <h3>Week {'ABCD'[week]}</h3>
          <div className="week-grid">
            {DAY_NAMES.map((name, day) => {
              const key = `${week}-${day}`
              const items = current.filter((i) => i.week === week && i.weekday === day)
              const template = templates.find((t) => t.id === c.templates[key])
              return (
                <div key={key}>
                  <h4>{name}</h4>
                  <Items items={items} onRemove={(x) => save({ items: c.items.filter((i) => i.id !== x) })} />
                  {adding === key ? (
                    <ItemForm
                      ink
                      taken={[...items, ...(template?.items ?? [])]}
                      onClose={() => setAdding(null)}
                      onAdd={(i) => save({ items: [...c.items, { ...i, week, weekday: day, from: null, until: null } satisfies CycleItem] })}
                    />
                  ) : (
                    <button type="button" className="quiet" aria-label={`Add to week ${'ABCD'[week]} ${name}`} onClick={() => setAdding(key)}>Add</button>
                  )}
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
        </div>
      ))}
      <DeleteButton what="pattern" onDelete={() => void run(change(`Deleted ${c.name}`, null, (tx) => tx.remove('cycles', c.id)))} />
    </section>
  )
}

function TemplateCard({ template: t }: { template: Template }) {
  const { run } = useApp()
  const [adding, setAdding] = useState(false)
  const save = (fields: Partial<Template>) =>
    void run(change(`Changed ${fields.name ?? t.name}`, null, (tx) => tx.patch('templates', t.id, fields)))
  return (
    <section className="box" aria-label={t.name}>
      <SavedText label="Day template" value={t.name} required onSave={(name) => save({ name })} />
      <Items items={t.items} onRemove={(x) => save({ items: t.items.filter((i) => i.id !== x) })} />
      {adding ? (
        <ItemForm ink={false} taken={t.items} onClose={() => setAdding(false)} onAdd={(i) => save({ items: [...t.items, i] })} />
      ) : (
        <button type="button" className="quiet" onClick={() => setAdding(true)}>Add a block</button>
      )}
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
        <h2>Repeating</h2>
        {cycles.map((c) => <CycleCard key={c.id} cycle={c} templates={templates} />)}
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
