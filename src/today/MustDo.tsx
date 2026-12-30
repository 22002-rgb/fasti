import type { PointerEvent } from 'react'
import { type Daily, isKept, isWon, type Must, mustsOn, runOf, scoreOn, wonRun } from '../../shared/daily'
import type { Block } from '../../shared/records'
import { addDays, DAY_NAMES, dayLabel, formatDate, formatTime, SNAP, weekday } from '../../shared/time'
import { Tick } from '../cards/ActivityCard'
import { setKept } from '../data/daily'
import type { useBlockDrag } from '../plan/useBlockDrag'
import { useApp } from '../ui/app'
import { useDaily } from './useDaily'

const TILES = 14
type Dragging = ReturnType<typeof useBlockDrag>
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

/** What a day must have, ticked off as it is kept. Keeping all of it wins the day. */
export function MustDo({ date, blocks = [], dragging }: { date: string; blocks?: Block[]; dragging?: Dragging }) {
  const { now, run } = useApp()
  const daily = useDaily()
  if (!daily) return null
  const musts = mustsOn(date, now.date, daily)
  const score = scoreOn(date, now.date, daily)
  const won = isWon(score)
  const wins = wonRun(now.date, daily)
  if (!musts.length)
    return (
      <section className="must" aria-label="Must do">
        <h2>Must do</h2>
        <p className="key">Nothing yet. Star a task, or add something to keep every day, in <a href="#tasks">Tasks</a>.</p>
      </section>
    )
  return (
    <section className="must" aria-label="Must do" data-won={won ? '' : undefined}>
      <h2>
        {won ? 'Day won' : 'Must do'}
        <span role="status" aria-label={`${score.done} of ${score.total} done`}>{score.done}<small>/{score.total}</small></span>
      </h2>
      <ul>
        {musts.map((m) => (
          <Row
            key={m.id} must={m} date={date} daily={daily} dragging={dragging}
            block={blocks.find((b) => b.activityId === m.id && !b.done) ?? blocks.find((b) => b.activityId === m.id)}
            onTick={(keep) => void run(setKept(m, date, keep))}
          />
        ))}
      </ul>
      <Tiles daily={daily} wins={wins} />
    </section>
  )
}

function Row({ must: m, date, daily, block, dragging, onTick }: { must: Must; date: string; daily: Daily; block?: Block; dragging?: Dragging; onTick: (keep: boolean) => void }) {
  const { now, open } = useApp()
  const kept = isKept(m, date, daily)
  const each = !!m.vow || m.activity?.kind === 'routine'
  const row = each ? runOf(m, now.date, daily) : 0
  const says = (
    <>
      <span>{m.title}</span>
      {block && !kept && <small>{formatTime(block.startMin)}</small>}
      {m.late && !kept && <small data-late="">since {dayLabel(m.activity!.star!, now.date)}</small>}
      {row > 0 && <small className="run" title={`Kept ${days(row)} in a row`}>{days(row)}</small>}
    </>
  )
  return (
    <li className="todo" data-kept={kept ? '' : undefined}>
      {date > now.date ? <span className="lead" /> : <Tick label={m.title} done={kept} onToggle={() => onTick(!kept)} />}
      {m.activity ? (
        <button
          type="button" className="todo-body"
          onPointerDown={(e: PointerEvent<HTMLElement>) => dragging?.begin(e, { id: m.id, label: m.title, startMin: null, lengthMin: SNAP }, 'move')}
          onClick={() => !dragging?.suppressClick.current && open({ kind: 'activity', id: m.id })}
          onContextMenu={(e) => e.preventDefault()}
        >{says}</button>
      ) : <div className="todo-body">{says}</div>}
    </li>
  )
}

/** One tile for each of the last two weeks, bronze for a day won. */
function Tiles({ daily, wins }: { daily: Daily; wins: number }) {
  const { now, goDay } = useApp()
  const past = Array.from({ length: TILES }, (_, i) => scoreOn(addDays(now.date, i - TILES + 1), now.date, daily))
  return (
    <div className="tiles">
      <div role="group" aria-label="The last two weeks">
        {past.map((s) => {
          const says = `${formatDate(s.date)}: ${s.total ? (isWon(s) ? 'won' : `${s.done} of ${s.total}`) : 'nothing to keep'}`
          return (
            <button key={s.date} type="button" aria-label={says} title={says} data-won={isWon(s) ? '' : undefined} data-today={s.date === now.date ? '' : undefined} onClick={() => goDay(s.date)}>
              <i style={{ height: `${s.total ? (s.done / s.total) * 100 : 0}%` }} />
            </button>
          )
        })}
      </div>
      <small>{wins > 0 ? <><b>{days(wins)}</b> won in a row</> : 'Finish all to win the day'}</small>
    </div>
  )
}

/** While a week is planned: which days each must still needs a time. */
export function MustPlan({ dates, blocks, dragging }: { dates: string[]; blocks: Block[]; dragging: Dragging }) {
  const { now, open } = useApp()
  const daily = useDaily()
  const ahead = dates.filter((d) => d >= now.date)
  if (!daily || !ahead.length) return null
  const all = new Map<string, Must>()
  for (const d of ahead) for (const m of mustsOn(d, now.date, daily)) if (!(m.activity && m.activity.kind !== 'routine' && isKept(m, d, daily))) all.set(m.id, m)
  const musts = [...all.values()]
  const vows = musts.filter((m) => m.vow)
  if (!musts.length) return null
  return (
    <section className="must" aria-label="Must do">
      <h2>Must do</h2>
      <ul>
        {musts.filter((m) => m.activity).map((m) => {
          const a = m.activity!
          const on = blocks.filter((b) => b.activityId === a.id && ahead.includes(b.date))
          const planned = new Set(on.map((b) => b.date)).size
          const enough = a.kind === 'routine' ? planned === ahead.length : planned > 0
          return (
            <li key={a.id} className="todo" data-kept={enough ? '' : undefined}>
              <button
                type="button" className="todo-body"
                onPointerDown={(e: PointerEvent<HTMLElement>) => dragging.begin(e, { id: a.id, label: a.title, startMin: null, lengthMin: SNAP }, 'move')}
                onClick={() => !dragging.suppressClick.current && open({ kind: 'activity', id: a.id })}
                onContextMenu={(e) => e.preventDefault()}
              >
                <span>{a.title}</span>
                <small>{a.kind === 'routine' ? `${planned} of ${days(ahead.length)}`
                  : on[0] ? `${DAY_NAMES[weekday(on[0].date)]} ${formatTime(on[0].startMin)}` : m.late ? 'Today' : dayLabel(a.star!, now.date)}</small>
              </button>
            </li>
          )
        })}
      </ul>
      {vows.length > 0 && <p className="key">Every day: {vows.map((v) => v.title).join(', ')}</p>}
    </section>
  )
}

export function useScore(date: string) {
  const { now } = useApp()
  const daily = useDaily()
  return daily && scoreOn(date, now.date, daily)
}
