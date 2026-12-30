import { endOf } from '../../shared/layout'
import type { Block } from '../../shared/records'
import { addDays, formatDate, formatTime, weekday } from '../../shared/time'
import { useBlockActions } from '../cards/BlockCard'
import { earlyEnd } from '../data/blocks'
import { useApp, usePhone, useWide } from '../ui/app'
import { Swatch } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'
import { Planner, useDay } from './Planner'
import { useAsked } from './Todo'

/** What to do now and what follows, in one line. Done sooner, it moves the day on. */
function NowNext({ blocks, minute, date }: { blocks: Block[]; minute: number; date: string }) {
  const { open, phone } = useApp()
  const { early } = useBlockActions()
  const current = blocks.find((b) => b.startMin <= minute && endOf(b) > minute)
  const next = blocks.find((b) => b.startMin > minute)
  const review = !phone && weekday(date) === 6
  if (!current && !next && !review) return null
  const link = (b: Block) => (
    <button type="button" onClick={() => open({ kind: 'block', id: b.id, date: b.date })}>{b.label}</button>
  )
  return (
    <p className="now-next">
      {current ? <span><b>Now</b> {link(current)} until {formatTime(endOf(current))}</span>
        : next && <span><b>Free</b> until {formatTime(next.startMin)}</span>}
      {current && earlyEnd(current, minute) !== null && (
        <button type="button" className="early" title={next && !next.done ? `Ends it now and starts ${next.label}` : 'Ends it now'} onClick={() => void early(current, blocks)}>
          <Icon name="check" />Finish early
        </button>
      )}
      {next && <span><b>Next</b> {link(next)} {formatTime(next.startMin)}</span>}
      {review && <a href="#review">Review the week</a>}
    </p>
  )
}

export function Today() {
  const { now, date, goDay, open } = useApp()
  const isToday = date === now.date
  const wide = useWide()
  const phone = usePhone()
  const asked = useAsked(date)
  const day = useDay(date)
  return (
    <>
      <Bar title={formatDate(date)} below={isToday && day && <NowNext blocks={day.blocks} minute={now.minute} date={date} />}>
        <nav aria-label="Day">
          <button type="button" className="icon-button" aria-label="Previous day" onClick={() => goDay(addDays(date, -1))}><Icon name="back" /></button>
          <button type="button" disabled={isToday} onClick={() => goDay(now.date)}>Today</button>
          <button type="button" className="icon-button" aria-label="Next day" onClick={() => goDay(addDays(date, 1))}><Icon name="next" /></button>
          {!phone && (
            <button type="button" className="day-type" title="Type of day, and dates to mark" onClick={() => open({ kind: 'day', date })}>
              {day?.type ? <><Swatch hue={day.type.hue ?? 0} />{day.type.name}</> : 'Day type'}
            </button>
          )}
          {!wide && asked && asked.total > 0 && (
            <button type="button" className="tally" data-won={asked.left ? undefined : ''} onClick={() => open({ kind: 'sheet', date })}>
              {asked.left ? `${asked.left} left` : 'Day won'}
            </button>
          )}
        </nav>
      </Bar>
      <Planner date={date} />
    </>
  )
}
