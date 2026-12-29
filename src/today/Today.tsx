import { useLiveQuery } from 'dexie-react-hooks'
import { endOf } from '../../shared/layout'
import type { Block } from '../../shared/records'
import { addDays, formatDate, formatTime, weekday } from '../../shared/time'
import { dayNotes, NO_NOTE } from '../data/prefs'
import { useApp, usePhone, useWide } from '../ui/app'
import { Icon } from '../ui/Icon'
import { Bar } from '../ui/Shell'
import { DueNow, Habits, useTally } from './Habits'
import { Planner, useDay } from './Planner'

const EVENING = 18 * 60
const MORNING = 11 * 60

/** What to do now and what follows, in one line, with a way to close or plan the day when it is time. */
function NowNext({ blocks, minute, date }: { blocks: Block[]; minute: number; date: string }) {
  const { open, phone } = useApp()
  const yesterday = addDays(date, -1)
  const notes = useLiveQuery(() => dayNotes(yesterday, date), [date])
  const current = blocks.find((b) => b.startMin <= minute && endOf(b) > minute)
  const next = blocks.find((b) => b.startMin > minute)
  const closing = notes && minute >= EVENING && !(notes.get(date) ?? NO_NOTE).closed
  const planning = notes && minute < MORNING && !(notes.get(yesterday) ?? NO_NOTE).closed && !blocks.length
  const review = !phone && weekday(date) === 6
  if (!current && !next && !closing && !planning && !review) return null
  const link = (b: Block) => (
    <button type="button" onClick={() => open({ kind: 'block', id: b.id, date: b.date })}>{b.label}</button>
  )
  return (
    <p className="now-next">
      {current ? <span><b>Now</b> {link(current)} until {formatTime(endOf(current))}</span>
        : next && <span><b>Free</b> until {formatTime(next.startMin)}</span>}
      {next && <span><b>Next</b> {link(next)} {formatTime(next.startMin)}</span>}
      {review && <a href="#review">Review the week</a>}
      {closing && <a className="close-link" href="#close"><Icon name="moon" />Close the day</a>}
      {planning && <a className="close-link" href={`#close/${yesterday}/plan`}>Plan the day</a>}
    </p>
  )
}

export function Today() {
  const { now, date, goDay, open } = useApp()
  const isToday = date === now.date
  const wide = useWide()
  const phone = usePhone()
  const tally = useTally(date)
  const day = useDay(date)
  const aim = useLiveQuery(async () => (await dayNotes(date, date)).get(date)?.aim, [date])
  return (
    <>
      <Bar
        title={formatDate(date)}
        below={(
          <>
            {isToday && day && <NowNext blocks={day.blocks} minute={now.minute} date={date} />}
            {!wide && isToday && <DueNow />}
          </>
        )}
      >
        <nav aria-label="Day">
          <button type="button" className="icon-button" aria-label="Previous day" onClick={() => goDay(addDays(date, -1))}><Icon name="back" /></button>
          <button type="button" disabled={isToday} onClick={() => goDay(now.date)}>Today</button>
          <button type="button" className="icon-button" aria-label="Next day" onClick={() => goDay(addDays(date, 1))}><Icon name="next" /></button>
          {!phone && <button type="button" className="icon-button" aria-label="Day options" title="Day options" onClick={() => open({ kind: 'day', date })}><Icon name="more" /></button>}
          {!wide && (
            <button type="button" className="tally" onClick={() => open({ kind: 'habits', date })}>
              Habits{tally.total > 0 && ` ${tally.answered}/${tally.total}`}
            </button>
          )}
        </nav>
      </Bar>
      <Planner
        date={date}
        above={!wide && aim && <p className="aim">{aim}</p>}
        aside={(
          <>
            {aim && <p className="aim">{aim}</p>}
            <section aria-label="Habits">
              <h2>Habits</h2>
              {isToday && <DueNow />}
              <Habits date={date} />
            </section>
          </>
        )}
      />
    </>
  )
}
