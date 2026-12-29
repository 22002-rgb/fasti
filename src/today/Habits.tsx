import { useState } from 'react'
import type { Checkin, Vow } from '../../shared/records'
import { DAY_END, DAY_START, formatTime, SNAP } from '../../shared/time'
import { checkinId, dueCheckin, heldDays } from '../../shared/vows'
import { change } from '../data/store'
import { useApp, useRows } from '../ui/app'
import { DeleteButton, Panel, SavedText } from '../ui/fields'
import { Icon } from '../ui/Icon'

const FIRST_TIMES = [8 * 60, 10 * 60, 16 * 60, 23 * 60]
const shortTime = (m: number) => formatTime(m).replace(/[ap]m$/, '')

const byName = (a: Vow, b: Vow) => a.name.localeCompare(b.name)
const say = { held: 'held', slipped: 'slipped', blank: 'cleared' }

function useMark(date: string) {
  const { run } = useApp()
  return (vows: Vow[], time: number, state: Checkin['state']) =>
    run(change(
      vows.length > 1 ? `${formatTime(time)}: all ${say[state]}` : `${vows[0].name}, ${formatTime(time)}: ${say[state]}`,
      date,
      async (tx) => {
        for (const v of vows)
          await tx.put('checkins', checkinId(v.id, date, time), { vowId: v.id, date, time, state })
      },
    ))
}

/** One press answers a check-in for every habit due. A slip still has to be confirmed one by one. */
export function DueNow() {
  const { now } = useApp()
  const vows = useRows('vows') ?? []
  const checkins = useRows('checkins') ?? []
  const mark = useMark(now.date)
  const due = dueCheckin(vows.sort(byName), checkins, now.date, now.minute)
  if (!due) return null
  return (
    <div className="due-now" role="group" aria-label={`${formatTime(due.time)} check-in`}>
      <span><b>{formatTime(due.time)} check-in</b> <small>{due.vows.map((v) => v.name).join(', ')}</small></span>
      <button type="button" className="primary" onClick={() => void mark(due.vows, due.time, 'held')}>
        {due.vows.length > 1 ? 'All held' : 'Held'}
      </button>
    </div>
  )
}

/** How many of a day's check-ins are answered. */
export function useTally(date: string) {
  const vows = (useRows('vows') ?? []).filter((v) => v.active)
  const checkins = useRows('checkins') ?? []
  const answered = checkins.filter(
    (c) => c.date === date && c.state !== 'blank' && vows.some((v) => v.id === c.vowId && v.times.includes(c.time)),
  ).length
  return { answered, total: vows.reduce((n, v) => n + v.times.length, 0) }
}

export function Habits({ date }: { date: string }) {
  const { now, open } = useApp()
  const mark = useMark(date)
  const all = useRows('vows') ?? []
  const checkins = useRows('checkins') ?? []
  const vows = all.filter((v) => v.active).sort(byName)
  const paused = all.filter((v) => !v.active)
  const times = [...new Set(vows.flatMap((v) => v.times))].sort((a, b) => a - b)
  const today = new Map(checkins.filter((c) => c.date === date).map((c) => [c.id, c.state]))
  return (
    <div className="habits">
      {vows.length > 0 && (
        <table>
          <thead>
            <tr>
              <td />
              {times.map((t) => <th key={t} scope="col" aria-label={formatTime(t)}>{shortTime(t)}</th>)}
            </tr>
          </thead>
          <tbody>
            {vows.map((v) => {
              const days = heldDays(v, checkins)
              return (
                <tr key={v.id}>
                  <th scope="row">
                    <button type="button" onClick={() => open({ kind: 'habit', id: v.id })}>
                      {v.name} <small>{days} {days === 1 ? 'day' : 'days'}</small>
                    </button>
                  </th>
                  {times.map((time) => {
                    if (!v.times.includes(time)) return <td key={time} />
                    const state = today.get(checkinId(v.id, date, time)) ?? 'blank'
                    return (
                      <td key={time}>
                        <button
                          type="button"
                          className="mark"
                          data-state={state}
                          disabled={date > now.date}
                          aria-label={`${v.name}, ${formatTime(time)}: ${state}`}
                          onClick={() => (state === 'blank' ? void mark([v], time, 'held') : open({ kind: 'mark', habitId: v.id, time, date }))}
                        ><i /></button>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {paused.map((v) => (
        <button key={v.id} type="button" className="quiet" onClick={() => open({ kind: 'habit', id: v.id })}>{v.name}, paused</button>
      ))}
      <button type="button" className="quiet" onClick={() => open({ kind: 'habit', id: null })}><Icon name="add" />Add a habit</button>
    </div>
  )
}

export function MarkCard(p: { habitId: string; time: number; date: string; onClose: () => void }) {
  const save = useMark(p.date)
  const vow = useRows('vows')?.find((v) => v.id === p.habitId)
  const [sure, setSure] = useState(false)
  const set = async (state: Checkin['state']) => {
    await save([vow!], p.time, state)
    p.onClose()
  }
  if (!vow) return null
  return (
    <Panel title={`${vow.name}, ${formatTime(p.time)}`} onClose={p.onClose}>
      {sure ? (
        <div className="form">
          <p>Confirm a slip? The count starts again from this day.</p>
          <div className="pair">
            <button type="button" className="primary" onClick={() => void set('slipped')}>Yes, I slipped</button>
            <button type="button" onClick={() => setSure(false)}>No</button>
          </div>
        </div>
      ) : (
        <div className="trio">
          <button type="button" onClick={() => void set('held')}>Held</button>
          <button type="button" onClick={() => setSure(true)}>Slipped</button>
          <button type="button" onClick={() => void set('blank')}>Clear</button>
        </div>
      )}
    </Panel>
  )
}

type Draft = Pick<Vow, 'name' | 'times' | 'startCount' | 'active'>

export function HabitCard(p: { id: string | null; onClose: () => void }) {
  const { run } = useApp()
  const all = useRows('vows')
  const [draft, setDraft] = useState<Draft>({ name: '', times: FIRST_TIMES, startCount: 0, active: true })
  const v = all?.find((x) => x.id === p.id)
  const count = all?.filter((x) => x.active).length ?? 0
  if (p.id && !v) return null
  const now: Draft = v ?? draft
  const set = (fields: Partial<Draft>) =>
    v
      ? void run(change(`Changed ${fields.name ?? v.name}`, null, (tx) => tx.patch('vows', v.id, fields)))
      : setDraft({ ...draft, ...fields })
  const choices: number[] = []
  for (let m = DAY_START; m < DAY_END; m += SNAP) if (!now.times.includes(m)) choices.push(m)
  return (
    <Panel title={v ? 'Habit' : 'New habit'} onClose={p.onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (v || !draft.name.trim()) return
          if (await run(change(`Added ${draft.name.trim()}`, null, (tx) => tx.add('vows', { ...draft, name: draft.name.trim() }))))
            p.onClose()
        }}
      >
        {!v && count >= 5 && <p>You have {count} habits. More than five tends to dilute each check-in.</p>}
        {v ? (
          <SavedText label="Habit" value={v.name} required onSave={(name) => set({ name })} />
        ) : (
          <label>
            Habit
            <input autoFocus required maxLength={120} autoComplete="off" value={draft.name} onChange={(e) => set({ name: e.target.value })} />
          </label>
        )}
        <fieldset className="chips">
          <legend>Check-in times</legend>
          {now.times.map((t) => (
            <button
              key={t}
              type="button"
              disabled={now.times.length === 1}
              aria-label={`Remove ${formatTime(t)}`}
              onClick={() => set({ times: now.times.filter((x) => x !== t) })}
            >{formatTime(t)} ×</button>
          ))}
          <select
            aria-label="Add a check-in time"
            value=""
            onChange={(e) => set({ times: [...now.times, Number(e.target.value)].sort((a, b) => a - b) })}
          >
            <option value="" disabled>Add time</option>
            {choices.map((m) => <option key={m} value={m}>{formatTime(m)}</option>)}
          </select>
        </fieldset>
        <label>
          Days already held
          <input
            type="number"
            min={0}
            max={100000}
            value={now.startCount}
            onChange={(e) => set({ startCount: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
          />
        </label>
        {v ? (
          <div className="pair">
            <button type="button" onClick={() => set({ active: !v.active })}>{v.active ? 'Pause' : 'Resume'}</button>
            <DeleteButton
              what="habit"
              onDelete={() => {
                p.onClose()
                void run(change(`Deleted ${v.name}`, null, (tx) => tx.remove('vows', v.id)))
              }}
            />
          </div>
        ) : (
          <button type="submit" className="primary">Add habit</button>
        )}
      </form>
    </Panel>
  )
}
