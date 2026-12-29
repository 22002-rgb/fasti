import { useLiveQuery } from 'dexie-react-hooks'
import { type FormEvent, useEffect, useState } from 'react'
import { endOf, nearestFit, overlaps } from '../../shared/layout'
import { dayFor, parse, type Parsed, type Part, type Repeat } from '../../shared/parse'
import type { Activity, Block } from '../../shared/records'
import { addDays, DAY_END, DAY_NAMES, DAY_START, dayLabel, formatLength, formatTime, SNAP, weekday } from '../../shared/time'
import { newActivity } from '../cards/ActivityCard'
import { addBlock, addRepeat } from '../data/blocks'
import { change, dayOn } from '../data/store'
import { type Adding, type Draft, useApp, useRows, useTabs, useWhenReady } from './app'
import { Panel } from './Panel'

type Values = Omit<Parsed, 'title'>
type Chosen = Partial<Values> & { ink?: boolean; routine?: boolean }
const PART: Record<keyof Values, Part> = {
  date: 'date', startMin: 'time', lengthMin: 'length', tabId: 'list', repeat: 'repeat',
}

const STARTS = Array.from({ length: (DAY_END - DAY_START) / SNAP }, (_, i) => DAY_START + i * SNAP)
const LENGTHS = Array.from({ length: 48 }, (_, i) => (i + 1) * SNAP)
const EVERY = [0, 1, 2, 3, 4, 5, 6]
const REPEATS: { key: string; label: string; value: Repeat | null }[] = [
  { key: '', label: 'Once', value: null },
  ...[1, 2, 3, 4].map((weeks) => ({
    key: `${weeks}:`, label: weeks === 1 ? 'Every week' : `Every ${weeks} weeks`, value: { weeks, days: null },
  })),
  { key: `1:${EVERY}`, label: 'Every day', value: { weeks: 1, days: EVERY } },
  { key: '1:0,1,2,3,4', label: 'Weekdays', value: { weeks: 1, days: [0, 1, 2, 3, 4] } },
]
const repeatKey = (r: Repeat | null) => (r ? `${r.weeks}:${r.days ?? ''}` : '')
const repeatLabel = (r: Repeat) =>
  `${r.weeks === 1 ? 'Every' : `Every ${r.weeks} weeks,`} ${r.days!.map((d) => DAY_NAMES[d]).join(', ')}`

/** Each understood part is a menu, so a wrong guess is one tap to put right. */
function Pill<T>(p: { label: string; on: boolean; value: string; options: { key: string; label: string; value: T }[]; onChange: (v: T) => void }) {
  return (
    <select
      className="pill"
      aria-label={p.label}
      data-on={p.on ? '' : undefined}
      value={p.value}
      onChange={(e) => p.onChange(p.options.find((o) => o.key === e.target.value)!.value)}
    >
      {p.options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
    </select>
  )
}

export function QuickAdd({ from, onClose }: { from: Adding; onClose: () => void }) {
  const { now, run, goDay, setDraft, open } = useApp()
  const savedTabs = useTabs()
  const activities = useRows('activities')
  const tabs = savedTabs ?? []
  const live = (activities ?? []).filter((a) => a.doneAt === null)
  const [text, setText] = useState(from.text ?? '')
  const [chosen, setChosen] = useState<Chosen>(() => ({
    ...(from.slot && { date: from.date, startMin: from.slot.startMin, lengthMin: from.slot.lengthMin }),
    ...(from.tabId && { tabId: from.tabId }),
    ...(from.due && { date: from.due }),
  }))
  const [problem, setProblem] = useState<string | null>(null)

  const read = (t: string, c: Chosen) => {
    // A part switched off gives its words back to the title.
    const ignore = new Set((Object.keys(PART) as (keyof Values)[]).filter((k) => c[k] === null).map((k) => PART[k]))
    return parse(t, { today: now.date, tabs, ignore })
  }
  const parsed = read(text, chosen)
  const v = { ...parsed, ...chosen }
  const type = (next: string) => {
    // The latest word wins: typing a new day replaces one picked from the menu.
    const after = read(next, chosen)
    const kept: Chosen = { ...chosen }
    for (const k of Object.keys(PART) as (keyof Values)[])
      if (after[k] !== null && JSON.stringify(after[k]) !== JSON.stringify(parsed[k])) delete kept[k]
    setChosen(kept)
    setText(next)
    setProblem(null)
  }
  const pick = (c: Chosen) => {
    setChosen({ ...chosen, ...c })
    setProblem(null)
  }

  const known = live.find((a) => a.title.toLowerCase() === v.title.toLowerCase())
  const isBlock = v.startMin !== null
  const base = from.date ?? now.date
  const date = dayFor(v, base, base === now.date ? now.minute : 0)
  const wantedLength = v.lengthMin ?? known?.defaultLength ?? 60
  const day = useLiveQuery(async () => (date && isBlock ? { date, ...(await dayOn(date)) } : null), [date, isBlock])
  const blocks = day?.date === date ? day!.blocks : null

  // Where it will really go: the nearest gap, unless it repeats, which keeps its time.
  const slotIn = (taken: Block[]): Draft | null => {
    if (v.startMin === null || !date) return null
    const lengthMin = Math.min(wantedLength, DAY_END - v.startMin)
    const start = v.repeat ? v.startMin : nearestFit(taken, v.startMin, lengthMin)
    return start === null ? null : { date, startMin: start, lengthMin }
  }
  const slot = blocks && slotIn(blocks)
  const moved = !!slot && slot.startMin !== v.startMin
  const inTheWay = moved && blocks?.find((b) => overlaps(b, { startMin: v.startMin!, lengthMin: slot.lengthMin }))

  useEffect(() => setDraft(slot), [slot?.date, slot?.startMin, slot?.lengthMin])
  useEffect(() => () => setDraft(null), [])

  const dated = v.date !== null
  const mustTab = tabs.find((t) => t.must) ?? tabs[0]
  const tab = tabs.find((t) => t.id === v.tabId) ?? mustTab
  // Something undated in a list like Culture is usually a routine, which stays after use.
  const routine = chosen.routine ?? (!dated && !tab?.must)
  const ink = chosen.ink ?? v.repeat !== null

  const show = date && date !== base ? { label: 'Show', run: () => goDay(date) } : undefined
  const saveBlock = async (a: Activity | undefined, label: string) => {
    // Enter can come before the preview has loaded, so the day is read afresh.
    const at = slotIn((await dayOn(date!)).blocks)
    if (!at) {
      setProblem('No gap that long on this day.')
      return false
    }
    const fields = { ...at, label, activityId: a?.id ?? null, ink, done: false }
    return run(v.repeat ? addRepeat(fields, v.repeat.weeks, v.repeat.days ?? [weekday(at.date)]) : addBlock(fields), show)
  }
  const submit = useWhenReady(savedTabs !== undefined && activities !== undefined, async () => {
    if (!v.title) return
    if (v.repeat && !isBlock) return setProblem('Add a time, such as 6pm, so it can repeat.')
    if (isBlock) {
      if (await saveBlock(known, known?.title ?? v.title)) onClose()
      return
    }
    if (!tab) return
    let id = ''
    const saved = await run(change(`Added ${v.title} to ${tab.name}`, null, async (tx) => {
      id = await tx.add('activities', {
        ...newActivity(v.title, tab.id, tab.must),
        kind: routine ? 'routine' : 'task', dueDate: v.date, defaultLength: v.lengthMin ?? 60,
      })
    }), { label: 'Open', run: () => open({ kind: 'activity', id }) })
    if (saved) onClose()
  })

  // With a time chosen, things already on your lists can be put there in one tap.
  const typed = v.title.toLowerCase()
  const matches = isBlock && !v.repeat && !known
    ? live.filter((a) => a.title.toLowerCase().includes(typed)).slice(0, 6)
    : []

  const dates = Array.from({ length: 35 }, (_, i) => addDays(now.date, i))
  if (date && !dates.includes(date)) dates.unshift(date)
  const starts = [...new Set([...STARTS, ...(v.startMin === null ? [] : [v.startMin])])].sort((a, b) => a - b)
  const repeats = v.repeat && !REPEATS.some((r) => r.key === repeatKey(v.repeat))
    ? [...REPEATS, { key: repeatKey(v.repeat), label: repeatLabel(v.repeat), value: v.repeat }]
    : REPEATS
  const hint = isBlock || v.date !== null || v.lengthMin !== null || v.tabId !== null || v.repeat !== null

  return (
    <Panel title="Add" onClose={onClose} centred={!from.slot} bare>
      <form className="quick-add" onSubmit={(e: FormEvent) => { e.preventDefault(); submit() }}>
        <input
          autoFocus
          aria-label="What to add"
          placeholder={from.slot ? 'What are you doing then?' : 'essay fri, or gym 6pm 1h'}
          maxLength={300}
          autoComplete="off"
          enterKeyHint="done"
          value={text}
          onChange={(e) => type(e.target.value)}
        />
        <div className="pills">
          <Pill
            label="Day"
            on={date !== null}
            value={date ?? ''}
            options={[
              ...(isBlock ? [] : [{ key: '', label: 'No date', value: null as string | null }]),
              ...(isBlock && v.date !== null ? [{ key: '', label: 'Any day', value: null }] : []),
              ...dates.map((d) => ({ key: d, label: dayLabel(d, now.date), value: d as string | null })),
            ]}
            onChange={(d) => pick({ date: d })}
          />
          <Pill
            label="Time"
            on={isBlock}
            value={String(v.startMin ?? '')}
            options={[{ key: '', label: 'No time', value: null as number | null },
              ...starts.map((m) => ({ key: String(m), label: formatTime(m), value: m }))]}
            onChange={(startMin) => pick({ startMin })}
          />
          <Pill
            label="Length"
            on={v.lengthMin !== null || isBlock}
            value={String(wantedLength)}
            options={LENGTHS.map((l) => ({ key: String(l), label: formatLength(l), value: l }))}
            onChange={(lengthMin) => pick({ lengthMin })}
          />
          {isBlock || v.repeat ? (
            <>
              <Pill label="Repeat" on={v.repeat !== null} value={repeatKey(v.repeat)} options={repeats} onChange={(repeat) => pick({ repeat })} />
              <Pill
                label="Kind" on={ink} value={ink ? 'ink' : ''}
                options={[{ key: '', label: 'Flexible', value: false }, { key: 'ink', label: 'Fixed', value: true }]}
                onChange={(i) => pick({ ink: i })}
              />
            </>
          ) : tab && (
            <>
              <Pill label="List" on value={tab.id} options={tabs.map((t) => ({ key: t.id, label: t.name, value: t.id }))} onChange={(tabId) => pick({ tabId, routine: undefined })} />
              <Pill
                label="After it's done" on={routine} value={routine ? 'routine' : ''}
                options={[{ key: '', label: 'Do once', value: false }, { key: 'routine', label: 'Routine', value: true }]}
                onChange={(r) => pick({ routine: r })}
              />
            </>
          )}
        </div>
        {matches.length > 0 && (
          <div className="chips" role="group" aria-label="From your lists">
            {matches.map((a) => (
              <button key={a.id} type="button" onClick={() => void saveBlock(a, a.title).then((ok) => ok && onClose())}>{a.title}</button>
            ))}
          </div>
        )}
        <div className="quick-foot">
          <p role="status" data-problem={problem ? '' : undefined}>
            {problem
              ?? (slot && (moved || hint)
                ? `${inTheWay ? `${inTheWay.label} is there, so ` : ''}${dayLabel(slot.date, now.date)}, ${formatTime(slot.startMin)} to ${formatTime(endOf(slot))}`
                : isBlock && blocks && !slot ? 'No gap that long on this day.' : '')}
          </p>
          <button type="submit" className="primary" disabled={!v.title}>Add</button>
        </div>
      </form>
    </Panel>
  )
}
