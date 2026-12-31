import { useLiveQuery } from 'dexie-react-hooks'
import { type FormEvent, useEffect, useState } from 'react'
import { KINDS, newActivity, starFor, starredFirst, starSays } from '../../shared/activities'
import { endOf, nearestFit, overlaps } from '../../shared/layout'
import { dayFor, parse, type Parsed, type Part } from '../../shared/parse'
import { byId, insideAny, landsAt } from '../../shared/groups'
import type { Activity, Block } from '../../shared/records'
import { DAY_END, dayLabel, formatTime, SNAP } from '../../shared/time'
import { PadFields } from '../cards/ActivityCard'
import { InsideFields } from '../cards/Group'
import { addBlock } from '../data/blocks'
import { join, type Joining } from '../data/groups'
import { change, dayOn } from '../data/store'
import { useStars } from '../today/useDaily'
import { type Adding, type Draft, useApp, useRows, useTabs, useWhenReady } from './app'
import { Segments } from './fields'
import { Icon } from './Icon'
import { Panel } from './Panel'
import { DayBox, LengthBox, MaybeTimeBox, NumberBox, RemindBox } from './typed'

type Values = Omit<Parsed, 'title'>
type Chosen = Partial<Values> & { remind?: number | null }
const PART: Record<keyof Values, Part> = {
  date: 'date', startMin: 'time', lengthMin: 'length', tabId: 'list',
}

/** One line becomes a task, or a block if it has a time. Everything it understood can be typed over. */
export function QuickAdd({ from, onClose }: { from: Adding; onClose: () => void }) {
  const { now, run, goDay, setDraft, phone } = useApp()
  const savedTabs = useTabs()
  const activities = useRows('activities')
  const tabs = savedTabs ?? []
  const live = (activities ?? []).filter((a) => a.doneAt === null)
  const stars = useStars()
  const [text, setText] = useState(from.text ?? '')
  const [chosen, setChosen] = useState<Chosen>(() => ({
    ...(from.slot && { date: from.date, startMin: from.slot.startMin, lengthMin: from.slot.lengthMin }),
    ...(from.tabId && { tabId: from.tabId }),
    ...(from.due && { date: from.due }),
  }))
  const [pad, setPad] = useState({ notes: '', inside: [] as Joining[], goalId: null as string | null, star: false, times: 7 })
  const [problem, setProblem] = useState<string | null>(null)

  const read = (t: string, c: Chosen) => {
    // A part switched off gives its words back to the title.
    const ignore = new Set((Object.keys(PART) as (keyof Values)[]).filter((k) => c[k] === null).map((k) => PART[k]))
    return parse(t, { today: now.date, tabs, ignore })
  }
  const parsed = read(text, chosen)
  const v = { ...parsed, ...chosen }
  const type = (next: string) => {
    // The latest word wins: typing a new day replaces one given below.
    const after = read(next, chosen)
    const kept: Chosen = { ...chosen }
    for (const k of Object.keys(PART) as (keyof Values)[])
      if (after[k] !== null && JSON.stringify(after[k]) !== JSON.stringify(parsed[k])) delete kept[k]
    setChosen(kept)
    setText(next)
    setProblem(null)
  }
  const pick = (c: Chosen) => {
    setChosen((old) => ({ ...old, ...c }))
    setProblem(null)
  }

  const known = live.find((a) => a.title.toLowerCase() === v.title.toLowerCase())
  const isBlock = v.startMin !== null
  const base = from.date ?? now.date
  const date = dayFor(v, base, base === now.date ? now.minute : 0)
  const day = useLiveQuery(async () => (date && isBlock ? { date, ...(await dayOn(date)) } : null), [date, isBlock])
  const blocks = day?.date === date ? day!.blocks : null

  const all = byId(activities ?? [])
  // Where it will really go: the nearest gap. A group needs room for what is inside, unless a length was given.
  const slotIn = (taken: Block[], a = known): Draft | null => {
    if (v.startMin === null || !date) return null
    const given = v.lengthMin !== null && v.lengthMin > SNAP ? v.lengthMin : null
    const lengthMin = Math.min(given ?? (a ? landsAt(a, all) : SNAP), DAY_END - v.startMin)
    const start = nearestFit(taken, v.startMin, lengthMin)
    return start === null ? null : { date, startMin: start, lengthMin }
  }
  const slot = blocks && slotIn(blocks)
  const moved = !!slot && slot.startMin !== v.startMin
  const inTheWay = moved && blocks?.find((b) => overlaps(b, { startMin: v.startMin!, lengthMin: slot.lengthMin }))

  useEffect(() => setDraft(slot), [slot?.date, slot?.startMin, slot?.lengthMin])
  useEffect(() => () => setDraft(null), [])

  const tab = tabs.find((t) => t.id === v.tabId) ?? tabs[0]
  const show = date && date !== base ? { label: 'Show', run: () => goDay(date) } : undefined

  const saveBlock = async (a: Activity | undefined, label: string) => {
    // Enter can come before the preview has loaded, so the day is read afresh.
    const at = slotIn((await dayOn(date!)).blocks, a)
    if (!at) {
      setProblem('No gap that long on this day.')
      return false
    }
    const fields = { ...at, label, activityId: a?.id ?? null, remind: chosen.remind ?? null, done: false }
    return run(addBlock(fields), show)
  }
  const submit = useWhenReady(savedTabs !== undefined && activities !== undefined, async () => {
    if (!v.title) return
    if (isBlock) {
      if (await saveBlock(known, known?.title ?? v.title)) onClose()
      return
    }
    if (!tab) return
    if (await run(change(`Added ${v.title} to ${tab.name}`, null, async (tx) => tx.add('activities', {
      ...newActivity(v.title, tab), dueDate: tab.kind === 'routine' ? null : v.date,
      notes: pad.notes, ...(pad.inside.length && { parts: await join(tx, pad.inside, tab) }), campaignId: pad.goalId,
      star: pad.star ? starFor(tab.kind ?? 'task', v.date, now.date) : null, starTimes: pad.times < 7 ? pad.times : null,
    })))) onClose()
  })

  // With a time chosen, tasks already noted can be put there in one tap, the most pressing first.
  const typed = v.title.toLowerCase()
  const inside = insideAny(live)
  const first = new Set(live.filter((a) => stars?.on(a, date ?? now.date)?.met === false).map((a) => a.id))
  const matches = v.startMin !== null && !known
    ? live.filter((a) => typed || !inside.has(a.id)).sort(starredFirst(first)).filter((a) => a.title.toLowerCase().includes(typed)).slice(0, phone ? 14 : 8)
    : []
  const hint = isBlock || v.date !== null

  return (
    <Panel title="Add" onClose={onClose} centred={!from.slot} bare>
      <form className="quick-add" onSubmit={(e: FormEvent) => { e.preventDefault(); submit() }}>
        <input
          autoFocus={!(phone && from.slot)}
          className="line"
          aria-label="What to add"
          placeholder={from.slot ? 'What are you doing then?' : 'essay fri, or gym 6pm 1h'}
          maxLength={300}
          autoComplete="off"
          enterKeyHint="done"
          value={text}
          onChange={(e) => type(e.target.value)}
        />
        {matches.length > 0 && (
          <div className="chips" role="group" aria-label="From your tasks">
            {matches.map((a) => (
              <button key={a.id} type="button" onClick={() => void saveBlock(a, a.title).then((ok) => ok && onClose())}>{a.title}</button>
            ))}
          </div>
        )}
        <div className="given">
          {(isBlock || tab?.kind !== 'routine') && (
            <DayBox live optional label={isBlock ? 'Day' : 'Due'} placeholder="No date" on={date !== null} value={date} onChange={(d) => pick({ date: d })} />
          )}
          <MaybeTimeBox live label="Time" placeholder="No time" on={v.startMin !== null} value={v.startMin} onChange={(startMin) => pick({ startMin })} />
          {isBlock && <LengthBox live on={v.lengthMin !== null} value={v.lengthMin ?? SNAP} onChange={(lengthMin) => pick({ lengthMin })} />}
          {isBlock && !phone && <RemindBox live on={chosen.remind != null} value={chosen.remind ?? null} onChange={(remind) => pick({ remind })} />}
        </div>
        {!isBlock && tab && (
          <>
            <Segments
              label="List" value={tab.id} onChange={(tabId) => pick({ tabId })}
              options={tabs.map((t) => ({ value: t.id, label: t.name }))}
            />
            <div className="star-row">
              <button type="button" className="star-line" aria-pressed={pad.star} onClick={() => setPad((old) => ({ ...old, star: !old.star }))}>
                <Icon name="star" />Star it for {starSays(tab.kind ?? 'task', v.date, now.date, pad.times)}
              </button>
              {pad.star && tab.kind === 'routine' && (
                <NumberBox live label="Days a week" hint="7 is every day" most={7} value={pad.times} onChange={(n) => setPad((old) => ({ ...old, times: n || 7 }))} />
              )}
            </div>
            {!phone && <PadFields
              notes={pad.notes} onNotes={(notes) => setPad((old) => ({ ...old, notes }))}
              inside={<InsideFields
                inside={pad.inside} tabId={tab.id}
                onAdd={(j) => setPad((old) => ({ ...old, inside: [...old.inside, j] }))}
                onRemove={(at) => setPad((old) => ({ ...old, inside: old.inside.filter((_, i) => i !== at) }))}
                onUp={(at) => setPad((old) => ({ ...old, inside: old.inside.map((j, i, all) => (i === at - 1 ? all[at] : i === at ? all[at - 1] : j)) }))}
              />}
              goalId={pad.goalId} onGoal={(goalId) => setPad((old) => ({ ...old, goalId }))}
            />}
          </>
        )}
        <div className="quick-foot">
          <p role="status" data-problem={problem ? '' : undefined}>
            {problem
              ?? (slot && (moved || hint)
                ? `${inTheWay ? `${inTheWay.label} is there, so ` : ''}${dayLabel(slot.date, now.date)}, ${formatTime(slot.startMin)} to ${formatTime(endOf(slot))}`
                : v.startMin !== null && blocks && !slot ? 'No gap that long on this day.'
                : !isBlock && tab ? KINDS.find((k) => k.value === (tab.kind ?? 'task'))!.about : '')}
          </p>
          <button type="submit" className="primary" disabled={!v.title}>Add</button>
        </div>
      </form>
    </Panel>
  )
}
