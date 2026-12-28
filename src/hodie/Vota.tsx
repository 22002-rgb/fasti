import { useState } from 'react'
import type { Checkin, Vow } from '../../shared/records'
import { DAY_END, DAY_START, formatTime, SNAP } from '../../shared/time'
import { checkinId, heldDays } from '../../shared/vows'
import { change } from '../data/store'
import { useApp } from '../ui/app'
import { DeleteButton, Panel, SavedText } from '../ui/fields'

const FIRST_TIMES = [8 * 60, 10 * 60, 16 * 60, 23 * 60]
const shortTime = (m: number) => formatTime(m).replace(/[ap]m$/, '')

export interface Mark { vow: Vow; time: number }

export function useMark(date: string) {
  const { run } = useApp()
  return ({ vow, time }: Mark, state: Checkin['state']) =>
    run(change(`${vow.name}, ${formatTime(time)}: ${state}`, date, (tx) =>
      tx.put('checkins', checkinId(vow.id, date, time), { vowId: vow.id, date, time, state })))
}

export function Vota(p: {
  vows: Vow[]
  checkins: Checkin[]
  date: string
  future: boolean
  onMark: (m: Mark) => void
  onVow: (id: string | null) => void
}) {
  const mark = useMark(p.date)
  const vows = p.vows.filter((v) => v.active)
  const times = [...new Set(vows.flatMap((v) => v.times))].sort((a, b) => a - b)
  const today = new Map(p.checkins.filter((c) => c.date === p.date).map((c) => [c.id, c.state]))
  return (
    <section className="vota" aria-label="Vota">
      <table>
        <thead>
          <tr>
            <th scope="col">Vota</th>
            {times.map((t) => <th key={t} scope="col" aria-label={formatTime(t)}>{shortTime(t)}</th>)}
          </tr>
        </thead>
        <tbody>
          {vows.map((v) => {
            const days = heldDays(v, p.checkins)
            return (
              <tr key={v.id}>
                <th scope="row">
                  <button type="button" onClick={() => p.onVow(v.id)}>
                    {v.name} <small>{days} {days === 1 ? 'day' : 'days'}</small>
                  </button>
                </th>
                {times.map((time) => {
                  if (!v.times.includes(time)) return <td key={time} />
                  const state = today.get(checkinId(v.id, p.date, time)) ?? 'blank'
                  return (
                    <td key={time}>
                      <button
                        type="button"
                        className="mark"
                        data-state={state}
                        disabled={p.future}
                        aria-label={`${v.name}, ${formatTime(time)}: ${state}`}
                        onClick={() => (state === 'blank' ? void mark({ vow: v, time }, 'held') : p.onMark({ vow: v, time }))}
                      ><i /></button>
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
      <button type="button" className="quiet" onClick={() => p.onVow(null)}>Add a vow</button>
    </section>
  )
}

export function MarkPanel(p: { mark: Mark; date: string; onClose: () => void }) {
  const save = useMark(p.date)
  const [sure, setSure] = useState(false)
  const set = async (state: Checkin['state']) => {
    await save(p.mark, state)
    p.onClose()
  }
  return (
    <Panel title={`${p.mark.vow.name}, ${formatTime(p.mark.time)}`} onClose={p.onClose}>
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

export function VowPanel(p: { vow: Vow | null; count: number; onClose: () => void }) {
  const { run } = useApp()
  const [draft, setDraft] = useState<Draft>({ name: '', times: FIRST_TIMES, startCount: 0, active: true })
  const v = p.vow
  const now: Draft = v ?? draft
  const set = (fields: Partial<Draft>) =>
    v
      ? void run(change(`Changed ${fields.name ?? v.name}`, null, (tx) => tx.patch('vows', v.id, fields)))
      : setDraft({ ...draft, ...fields })
  const choices: number[] = []
  for (let m = DAY_START; m < DAY_END; m += SNAP) if (!now.times.includes(m)) choices.push(m)
  return (
    <Panel title={v ? 'Vow' : 'New vow'} onClose={p.onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (v || !draft.name.trim()) return
          if (await run(change(`Added ${draft.name.trim()}`, null, (tx) => tx.add('vows', { ...draft, name: draft.name.trim() }))))
            p.onClose()
        }}
      >
        {!v && p.count >= 5 && <p>You have {p.count} vows. More than five tends to dilute each check-in.</p>}
        {v ? (
          <SavedText label="Vow" value={v.name} required onSave={(name) => set({ name })} />
        ) : (
          <label>
            Vow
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
          Days already held (for example, from Res Gestae)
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
            <button type="button" onClick={() => set({ active: !v.active })}>{v.active ? 'Pause vow' : 'Resume vow'}</button>
            <DeleteButton
              what="vow"
              onDelete={() => {
                p.onClose()
                void run(change(`Deleted ${v.name}`, null, (tx) => tx.remove('vows', v.id)))
              }}
            />
          </div>
        ) : (
          <button type="submit" className="primary">Add vow</button>
        )}
      </form>
    </Panel>
  )
}
