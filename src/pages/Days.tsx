import { type PointerEvent, useMemo, useRef, useState } from 'react'
import { anchors, type DayRule, dayTypesOf, type Every, everyLabel, isHoliday, listed, ruleLabel, runsOn, typeOn } from '../../shared/daytypes'
import { isPattern, seriesOf } from '../../shared/ordo'
import { readDays, readEvery } from '../../shared/parse'
import type { Cycle, Template } from '../../shared/records'
import { addDays, DAY_NAMES, dayLabel, formatDate, formatLength, formatTime, mondayOf, shortDate, weekday } from '../../shared/time'
import { addMonths, monthName } from '../calendar/dates'
import { stopRepeat } from '../data/blocks'
import { endRule, newType, setDays, setRuleEnd } from '../data/days'
import { useApp, useRows } from '../ui/app'
import { AddLine, Swatch } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'
import { DayBox, Typed } from '../ui/typed'
import { TypeEditor } from './TypeEditor'

const flag = (on: unknown) => (on ? '' : undefined)

/** Types of day, laid out once, and which days are which. */
export function Days({ view }: { view: string }) {
  const { run } = useApp()
  const types = useRows('templates')?.sort((a, b) => a.name.localeCompare(b.name))
  const cycles = useRows('cycles')
  if (!types || !cycles) return null
  const editing = types.find((t) => t.id === view)
  if (editing) return <TypeEditor key={editing.id} type={editing} />
  const add = (name: string) => {
    const id = crypto.randomUUID()
    void run(newType(name, [], id)).then((ok) => ok && (location.hash = `days/${id}`))
  }
  return (
    <>
      <Bar title="Day types" />
      <main className="page day-types">
        <section className="types" aria-label="Types">
          {types.map((t) => {
            const total = t.items.reduce((n, i) => n + i.lengthMin, 0)
            return (
              <a key={t.id} href={`#days/${t.id}`} className="type-card" data-hue={t.hue ?? 0}>
                <b><Swatch hue={t.hue ?? 0} />{t.name}</b>
                <small>{t.items.length ? `${t.items.length} ${t.items.length === 1 ? 'block' : 'blocks'}, ${formatLength(total)}` : 'Empty, press to plan it'}</small>
              </a>
            )
          })}
          <AddLine label="New type" onAdd={add} />
        </section>
        {types.length > 0 ? <Painter types={types} /> : <p className="empty">Lay out each type of day once, then say which days it falls on.</p>}
        <OldRepeats cycles={cycles} />
      </main>
    </>
  )
}

type By = 'date' | 'weekday'

/** Pick days, pick what they are, pick how often they come round. */
function Painter({ types }: { types: Template[] }) {
  const { now, run, open } = useApp()
  const prefs = useRows('prefs') ?? []
  const events = useRows('events') ?? []
  const plan = useMemo(() => dayTypesOf(prefs), [prefs])
  const [from, setFrom] = useState(() => addMonths(now.date, 0))
  const [chosen, setChosen] = useState<string[]>([])
  const [typeId, setType] = useState<string | null>(null)
  const [every, setEvery] = useState<Every | null>(null)
  const [by, setBy] = useState<By>('date')
  const [until, setUntil] = useState<string | null>(null)
  const type = types.find((t) => t.id === typeId) ?? null
  const months = [from, addMonths(from, 1)]
  const picked = new Set(chosen)
  const rhythm: Every | null = every && (every.unit === 'month' ? { ...every, by } : every)
  const ready = chosen.length > 0 && typeId !== null
  const preview = rhythm && chosen.length ? { id: '', typeId: '', dates: anchors(chosen, rhythm), until, made: 0, ...rhythm } satisfies DayRule : null

  const pickDays = (days: string[]) => {
    const next = days.filter((d) => d >= now.date).sort()
    setChosen(next)
    if (next[0] && (next[0] < from || next[0] >= addMonths(from, 2))) setFrom(addMonths(next[0], 0))
  }
  const save = async () => {
    if (!ready) return
    if (await run(setDays(chosen, type, rhythm, until, now.date))) {
      setChosen([])
      setEvery(null)
      setUntil(null)
    }
  }
  const sentence = !chosen.length ? '' : (rhythm ? ruleLabel({ ...rhythm, dates: anchors(chosen, rhythm) }) : countOf(chosen)) + (until && rhythm ? ` until ${shortDate(until)}` : '')

  const same = (e: Every | null) => (e === null ? every === null : every?.unit === e.unit && every.every === e.every)
  const usual: [string, Every | null][] = [
    ['Just these', null], ['Weekly', { unit: 'week', every: 1 }], ['Fortnightly', { unit: 'week', every: 2 }], ['Monthly', { unit: 'month', every: 1 }],
  ]
  const typedEvery = usual.some(([, e]) => same(e)) ? null : every
  return (
    <section className="painter" aria-label="Which days">
      <div className="paint-months">
        <nav aria-label="Months">
          <button type="button" className="icon-button" aria-label="Earlier" disabled={from <= addMonths(now.date, 0)} onClick={() => setFrom(addMonths(from, -1))}><Icon name="back" /></button>
          <button type="button" className="icon-button" aria-label="Later" onClick={() => setFrom(addMonths(from, 1))}><Icon name="next" /></button>
        </nav>
        {months.map((m) => (
          <PickMonth
            key={m} month={m} picked={picked} onPick={pickDays}
            typeAt={(d) => types.find((t) => t.id === typeOn(d, plan, events))} holiday={(d) => isHoliday(d, events)}
            next={(d) => !!preview && !picked.has(d) && !isHoliday(d, events) && runsOn(preview, d)}
          />
        ))}
      </div>
      <form className="box paint" aria-label="Set days" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <Typed<string[]>
          label="Days" placeholder="Pick on the calendar, or type" hint="such as next 13 days, sat sun, or 3 to 20 march" optional
          value={chosen.length ? chosen : null} show={countOf} read={(t) => readDays(t, now.date)} onChange={(d) => pickDays(d ?? [])}
        />
        <div className="field" role="group" aria-label="Type">
          <span>Type</span>
          <div className="chips">
            {types.map((t) => <button key={t.id} type="button" aria-pressed={typeId === t.id} onClick={() => setType(t.id)}><Swatch hue={t.hue ?? 0} />{t.name}</button>)}
            <button type="button" aria-pressed={typeId === ''} title="No type, so nothing is planned" onClick={() => setType('')}>Plain</button>
          </div>
        </div>
        <div className="field" role="group" aria-label="How often">
          <span>How often</span>
          <div className="chips">
            {usual.map(([name, e]) => <button key={name} type="button" aria-pressed={same(e)} onClick={() => setEvery(e)}>{name}</button>)}
            <Typed<Every>
              label="Any other rhythm" hideLabel placeholder="Every…" hint="such as every 3 weeks, 10 days or 2 months" on={!!typedEvery}
              value={typedEvery} show={everyLabel} read={readEvery} onChange={(e) => setEvery(e)} optional
            />
          </div>
        </div>
        {every?.unit === 'month' && chosen.length > 0 && (
          <div className="chips" role="group" aria-label="Which day of the month">
            {(['date', 'weekday'] as const).map((b) => {
              const label = ruleLabel({ ...every, by: b, dates: anchors(chosen, { ...every, by: b }) })
              return <button key={b} type="button" aria-pressed={by === b} onClick={() => setBy(b)}>{label.slice(label.indexOf(' on ') + 1).replace(/^o/, 'O')}</button>
            })}
          </div>
        )}
        {every && <DayBox label="Ends" optional placeholder="Never" value={until} onChange={(d) => setUntil(d && chosen[0] && d < chosen[0] ? chosen[0] : d)} />}
        <p role="status">{sentence && <><b>{sentence}</b>{typeId !== null && <>: {type?.name ?? 'Plain'}</>}</>}</p>
        <div className="card-foot">
          <button type="submit" className="primary" disabled={!ready}>Set days</button>
          {chosen.length > 0 && <button type="button" onClick={() => setChosen([])}>Clear</button>}
        </div>
      </form>
      <Rules types={types} rules={plan.rules} picks={plan.picks} onOpen={(date) => open({ kind: 'day', date })} />
    </section>
  )
}

/** Days in a few words: one, a run, a set of weekdays, or a count. */
function countOf(days: string[]): string {
  const sorted = [...days].sort()
  if (sorted.length === 1) return formatDate(sorted[0])
  if (sorted.every((d, i) => i === 0 || d === addDays(sorted[i - 1], 1))) return `${shortDate(sorted[0])} to ${shortDate(sorted.at(-1)!)}`
  return sorted.length <= 4 ? listed(sorted.map(shortDate)) : `${sorted.length} days`
}

/** One month to pick from. Press a day, drag over several, or press a weekday's name for all of them. */
function PickMonth(p: {
  month: string; picked: Set<string>; onPick: (days: string[]) => void
  typeAt: (d: string) => Template | undefined; holiday: (d: string) => boolean; next: (d: string) => boolean
}) {
  const { now } = useApp()
  const drag = useRef<{ from: string; before: Set<string>; off: boolean } | null>(null)
  const cells: string[] = []
  for (let d = mondayOf(p.month); d < addMonths(p.month, 1); d = addDays(d, 1)) cells.push(d)
  const mine = cells.filter((d) => d >= p.month && d >= now.date)

  const sweep = (to: string) => {
    const s = drag.current!
    const [a, b] = s.from < to ? [s.from, to] : [to, s.from]
    const next = new Set(s.before)
    for (let d = a; d <= b; d = addDays(d, 1)) if (s.off) next.delete(d); else next.add(d)
    p.onPick([...next])
  }
  const down = (e: PointerEvent<HTMLElement>) => {
    const date = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-date]:not(:disabled)')?.dataset.date
    if (!date || e.button !== 0) return
    drag.current = { from: date, before: p.picked, off: p.picked.has(date) }
    sweep(date)
    const move = (ev: globalThis.PointerEvent) => {
      const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLButtonElement>('button[data-date]:not(:disabled)')?.dataset.date
      if (over && drag.current) sweep(over)
    }
    const up = () => {
      drag.current = null
      for (const type of ['pointerup', 'pointercancel']) window.removeEventListener(type, up)
      window.removeEventListener('pointermove', move)
    }
    window.addEventListener('pointermove', move)
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, up)
  }
  const toggle = (days: string[]) => {
    const all = days.every((d) => p.picked.has(d))
    const next = new Set(p.picked)
    for (const d of days) if (all) next.delete(d); else next.add(d)
    p.onPick([...next])
  }
  return (
    <div className="pick" role="group" aria-label={`${monthName(p.month)} ${p.month.slice(0, 4)}`}>
      <h3>{monthName(p.month)} {p.month.slice(0, 4)}</h3>
      <div onPointerDown={down}>
        {DAY_NAMES.map((n, i) => {
          const all = mine.filter((d) => weekday(d) === i)
          return <button key={n} type="button" className="name" disabled={!all.length} aria-label={`Every ${n} in ${monthName(p.month)}`} onClick={() => toggle(all)}>{n}</button>
        })}
        {cells.map((d) => {
          if (d < p.month) return <span key={d} />
          const type = p.typeAt(d)
          return (
            <button
              key={d} type="button" className="pick-day" data-date={d} disabled={d < now.date} aria-pressed={p.picked.has(d)}
              aria-label={`${formatDate(d)}${type ? `, ${type.name}` : ''}${p.holiday(d) ? ', holiday' : ''}`} title={type?.name ?? (p.holiday(d) ? 'Holiday' : undefined)}
              data-hue={type ? type.hue ?? 0 : undefined} data-today={flag(d === now.date)} data-holiday={flag(p.holiday(d))} data-next={flag(p.next(d))}
              // A press is handled as it goes down, so this is only for the keyboard.
              onClick={(e) => e.detail === 0 && toggle([d])}
            >{Number(d.slice(8))}{type && <small aria-hidden="true">{type.name.replace(/\s+day$/i, '')}</small>}</button>
          )
        })}
      </div>
    </div>
  )
}

/** Everything set so far, in words. */
function Rules({ types, rules, picks, onOpen }: { types: Template[]; rules: DayRule[]; picks: Map<string, string>; onOpen: (date: string) => void }) {
  const { now, run } = useApp()
  const live = rules.filter((r) => r.until === null || r.until >= now.date)
  const byHand = [...picks].filter(([d]) => d >= now.date).sort(([a], [b]) => a.localeCompare(b))
  const groups = Map.groupBy(byHand, ([, id]) => id)
  if (!live.length && !byHand.length) return null
  const nameOf = (id: string) => types.find((t) => t.id === id)
  return (
    <section className="rules" aria-label="Set so far">
      <h2>Set so far</h2>
      <ul>
        {live.map((r) => (
          <li key={r.id} aria-label={ruleLabel(r)}>
            <b><Swatch hue={r.typeId ? nameOf(r.typeId)?.hue ?? 0 : null} />{nameOf(r.typeId)?.name ?? 'Plain'}</b>
            <span>{ruleLabel(r)}{r.dates[0] > now.date && <small> from {shortDate(r.dates[0])}</small>}</span>
            <DayBox label={`Last day of ${ruleLabel(r)}`} hideLabel optional placeholder="No end" value={r.until} onChange={(until) => void run(setRuleEnd(r, until, now.date))} />
            <button type="button" className="icon-button" aria-label={`Stop ${ruleLabel(r)}`} title="Stop from today" onClick={() => void run(endRule(r, now.date))}><Icon name="trash" /></button>
          </li>
        ))}
        {[...groups].map(([id, days]) => (
          <li key={`hand ${id}`} className="by-hand">
            <b><Swatch hue={id ? nameOf(id)?.hue ?? 0 : null} />{nameOf(id)?.name ?? 'Plain'}</b>
            <span className="chips">{days.slice(0, 24).map(([d]) => <button key={d} type="button" onClick={() => onOpen(d)}>{dayLabel(d, now.date)}</button>)}{days.length > 24 && <small>and {days.length - 24} more</small>}</span>
          </li>
        ))}
      </ul>
      {live.length > 1 && <p className="key">Where two fall on the same day, the one higher up wins. Single days win over both.</p>}
    </section>
  )
}

/** Blocks set to repeat before day types. Shown only while some still run. */
function OldRepeats({ cycles }: { cycles: Cycle[] }) {
  const { now, run } = useApp()
  const seen = new Set<string>()
  const rows = cycles.flatMap((cycle) => (isPattern(cycle) && cycle.endDate < now.date ? [] : cycle.items)
    .filter((i) => i.until === null || i.until >= now.date).flatMap((i) => {
      if (seen.has(i.id)) return []
      const lines = seriesOf(cycle, i)
      for (const l of lines) seen.add(l.id)
      return [{ cycle, lines }]
    }))
  if (!rows.length) return null
  return (
    <section className="rules" aria-label="Older repeating blocks">
      <h2>Older repeating blocks</h2>
      <p className="key">These still appear on their days. Once a day type covers one, stop it here.</p>
      <ul>
        {rows.map(({ cycle, lines }) => (
          <li key={lines[0].id}>
            <b>{lines[0].label}</b>
            <span>{listed([...new Set(lines.map((l) => l.weekday))].sort().map((d) => DAY_NAMES[d]))}{cycle.weeks > 1 && `, every ${cycle.weeks} weeks`}, {formatTime(lines[0].startMin)}</span>
            <button type="button" className="icon-button" aria-label={`Stop ${lines[0].label}`} title="Stop from today" onClick={() => void run(stopRepeat(cycle, lines, now.date))}><Icon name="trash" /></button>
          </li>
        ))}
      </ul>
    </section>
  )
}
