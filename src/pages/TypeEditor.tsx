import { useLiveQuery } from 'dexie-react-hooks'
import { type PointerEvent, useMemo, useRef, useState } from 'react'
import { endOf, type Moved, nearestFit, overlaps, type Slot, squeezeIn, stretch, visibleRange } from '../../shared/layout'
import { byId, insideAny, landsAt, withParts } from '../../shared/groups'
import type { PlanItem, Template } from '../../shared/records'
import { DAY_END, formatLength } from '../../shared/time'
import { deleteType, newType, copyItems, saveType } from '../data/days'
import { DEFAULT_HOURS, getHours } from '../data/prefs'
import { Timeline } from '../plan/Timeline'
import { useBlockDrag } from '../plan/useBlockDrag'
import { Lead } from '../cards/ActivityCard'
import { useApp, useRows, useTabs } from '../ui/app'
import { Fold } from '../ui/Fold'
import { DeleteButton, Panel, SavedText } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'
import { LengthBox, RemindBox, TimeBox } from '../ui/typed'

/** The day drawn here is no date in particular. */
const ANY = 'any'
const NEVER = { date: '', minute: 0 }
const PX_PER_MIN = 22 / 15

/** One repeat on a timeline, with routines beside it to drag in. */
export function TypeEditor({ type: t }: { type: Template }) {
  const { run, now, say } = useApp()
  const saved = useRows('activities')
  const all = useMemo(() => byId(saved ?? []), [saved])
  const activities = (saved ?? []).filter((a) => a.doneAt === null)
  const inside = insideAny(activities)
  const routines = activities.filter((a) => a.kind === 'routine' && !inside.has(a.id)).sort((a, b) => a.title.localeCompare(b.title))
  const lists = (useTabs() ?? []).map((tab) => ({ tab, rows: routines.filter((a) => a.tabId === tab.id) })).filter((l) => l.rows.length)
  const hours = useLiveQuery(getHours) ?? DEFAULT_HOURS
  const [openId, setOpen] = useState<string | null>(null)
  const [drawn, setDrawn] = useState<Slot | null>(null)
  const blocks = useMemo(() => t.items.map((i) => withParts({ ...i, date: ANY, done: false, updatedAt: 0, deletedAt: null }, all)), [t.items, all])
  const range = visibleRange(hours, drawn ? [...blocks, drawn] : blocks, null)
  const columns = useMemo(() => [{ date: ANY, blocks }], [blocks])
  const timeline = useRef<HTMLDivElement>(null)

  const save = (items: PlanItem[], message: string) => run(saveType(t, { items }, now.date, message))
  const put = (id: string, fields: Partial<PlanItem>, moved: Moved[] = []) => {
    const giving = new Map(moved.map((m) => [m.id, m]))
    return save(t.items.map((i) => (i.id === id ? { ...i, ...fields } : { ...i, ...giving.get(i.id) })), `Changed ${t.name}`)
  }
  const dragging = useBlockDrag({
    timeline, columns, range, pxPerMin: PX_PER_MIN,
    onDrop: async (source, to, _, moved) => {
      const slot = { startMin: to.startMin, lengthMin: to.lengthMin }
      if (source.startMin !== null) return put(source.id, slot, moved)
      return save([...t.items, { id: crypto.randomUUID(), ...slot, label: source.label, activityId: source.id }], `Added ${source.label} to ${t.name}`)
    },
  })
  const item = t.items.find((i) => i.id === openId)
  const others = t.items.filter((i) => i.id !== openId)
  const start = (wanted: number) => {
    if (!item) return
    const slot = { startMin: Math.min(wanted, DAY_END - item.lengthMin), lengthMin: item.lengthMin }
    const moved = others.some((o) => overlaps(o, slot)) ? squeezeIn(others, slot) : []
    if (moved) return void put(item.id, slot, moved)
    const free = nearestFit(others, slot.startMin, slot.lengthMin)
    if (free === null) say('No gap that long on this day.')
    else void put(item.id, { startMin: free })
  }
  const length = (wanted: number) => {
    if (!item) return
    const { slot, moved } = stretch(others, item, 'end', item.startMin + wanted)
    void put(item.id, { lengthMin: slot.lengthMin }, moved)
  }
  const total = t.items.reduce((n, i) => n + i.lengthMin, 0)
  const ghost = dragging.drag?.ghost
  return (
    <>
      <Bar title={t.name}>
        <nav aria-label="Repeat"><a className="bar-link" href="#days">Done</a></nav>
      </Bar>
      <main className="day">
        <div>
          <Timeline
            timeline={timeline} dragging={dragging} columns={columns} range={range} pxPerMin={PX_PER_MIN} now={NEVER}
            selectedId={openId} draft={drawn && { ...drawn, date: ANY }}
            onOpen={(b) => { setDrawn(null); setOpen(b.id) }}
            onPick={(_, slot) => { setOpen(null); setDrawn(slot) }}
            onParts={(b, parts) => void put(b.id, { parts })}
          />
        </div>
        <aside>
          <section aria-label="Tasks">
            <h2>Tasks</h2>
            <p className="key">Drag a routine onto the day. For anything else, press an empty time.</p>
            <div className="todo-list">
              {lists.map(({ tab, rows }) => <Fold key={tab.id} id={`repeat ${tab.id}`} name={tab.name} items={rows} few={0} startOpen>{(a) => {
                const on = t.items.filter((i) => i.activityId === a.id)
                return (
                  <li key={a.id} className="todo" data-quiet={on.length ? '' : undefined}>
                    <Lead activity={a} />
                    <button
                      type="button" className="todo-body" onContextMenu={(e) => e.preventDefault()}
                      onPointerDown={(e: PointerEvent<HTMLElement>) => dragging.begin(e, { id: a.id, label: a.title, startMin: null, lengthMin: landsAt(a, all) }, 'move')}
                      onClick={() => {
                        if (dragging.suppressClick.current) return
                        const at = nearestFit(t.items, Math.max(range.from, ...t.items.map(endOf)), landsAt(a, all))
                        if (at !== null) void save([...t.items, { id: crypto.randomUUID(), startMin: at, lengthMin: landsAt(a, all), label: a.title, activityId: a.id }], `Added ${a.title} to ${t.name}`)
                      }}
                    ><span>{a.title}</span>{on.length > 0 && <small>{formatLength(on.reduce((n, i) => n + i.lengthMin, 0))}</small>}</button>
                  </li>
                )
              }}</Fold>)}
            </div>
            {!routines.length && <p className="key">No routines yet. <a href="#tasks">Add some in Tasks</a></p>}
          </section>
          <section aria-label="This repeat" className="box type-box">
            <SavedText label="Name" required value={t.name} onSave={(name) => void run(saveType(t, { name }, now.date))} />
            <p className="key">{t.items.length ? `${formatLength(total)} planned` : 'Nothing planned yet'}. Changes reach every {t.name} not yet done.</p>
            <div className="card-foot">
              <button type="button" onClick={() => {
                const id = crypto.randomUUID()
                void run(newType(`${t.name} copy`, copyItems(t.items), id)).then((ok) => ok && (location.hash = `days/${id}`))
              }}>Duplicate</button>
              <DeleteButton what="repeat" onDelete={() => { location.hash = 'days'; void run(deleteType(t, now.date)) }} />
            </div>
          </section>
        </aside>
      </main>
      {ghost && <div className="ghost" style={{ left: ghost.x, top: ghost.y }}>{ghost.label}</div>}
      {drawn && (
        <NewItem
          key={`${drawn.startMin}`} slot={drawn} taken={t.items} onSlot={setDrawn} onClose={() => setDrawn(null)}
          onAdd={(label) => {
            const known = activities.find((a) => a.title.toLowerCase() === label.toLowerCase())
            void save([...t.items, { id: crypto.randomUUID(), ...drawn, label: known?.title ?? label, activityId: known?.id ?? null }], `Added ${label} to ${t.name}`).then((ok) => ok && setDrawn(null))
          }}
        />
      )}
      {item && (
        <Panel key={item.id} title={item.label} onClose={() => setOpen(null)} bare={!item.activityId}>
          <div className="form">
            {!item.activityId && <div className="card-title"><SavedText label="Title" hideLabel required value={item.label} onSave={(label) => void put(item.id, { label })} /></div>}
            <div className="trio">
              <TimeBox value={item.startMin} onChange={start} />
              <LengthBox value={item.lengthMin} onChange={length} />
              <RemindBox value={item.remind ?? null} placeholder="Usual" onChange={(remind) => void put(item.id, { remind })} />
            </div>
            <div className="card-foot">
              <button type="button" onClick={() => { setOpen(null); void save(others, `Removed ${item.label} from ${t.name}`) }}><Icon name="trash" />Delete</button>
            </div>
          </div>
        </Panel>
      )}
    </>
  )
}

function NewItem(p: { slot: Slot; taken: PlanItem[]; onSlot: (s: Slot) => void; onAdd: (label: string) => void; onClose: () => void }) {
  const [label, setLabel] = useState('')
  const clash = p.taken.find((i) => overlaps(i, p.slot))
  return (
    <Panel title="Add a block" onClose={p.onClose} bare>
      <form className="quick-add" onSubmit={(e) => { e.preventDefault(); if (label.trim() && !clash) p.onAdd(label.trim()) }}>
        <input autoFocus className="line" aria-label="What to add" placeholder="What is it?" maxLength={120} autoComplete="off" value={label} onChange={(e) => setLabel(e.target.value)} />
        <LengthBox live value={p.slot.lengthMin} onChange={(lengthMin) => p.onSlot({ ...p.slot, lengthMin: Math.min(lengthMin, DAY_END - p.slot.startMin) })} />
        <div className="quick-foot">
          <p role="status" data-problem={clash ? '' : undefined}>{clash && `${clash.label} is already there.`}</p>
          <button type="submit" className="primary" disabled={!label.trim() || !!clash}>Add</button>
        </div>
      </form>
    </Panel>
  )
}
