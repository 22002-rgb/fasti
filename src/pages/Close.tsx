import { useLiveQuery } from 'dexie-react-hooks'
import { addDays, dayLabel, formatDate, formatLength, weekday } from '../../shared/time'
import { Tick } from '../cards/ActivityCard'
import { useBlockActions } from '../cards/BlockCard'
import { applyTemplate } from '../data/blocks'
import { dayNotes, NO_NOTE, setDayNote } from '../data/prefs'
import { DueNow } from '../today/Habits'
import { Planner, useDay } from '../today/Planner'
import { useApp, useRows } from '../ui/app'
import { SavedText } from '../ui/fields'
import { Bar } from '../ui/Shell'

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const useNote = (date: string) => useLiveQuery(async () => ({ date, ...((await dayNotes(date, date)).get(date) ?? NO_NOTE) }), [date])

/** Two pages to end a day on: what it came to, then the one after it. "#close/2027-03-02/plan" is the second. */
export function Close({ view }: { view: string }) {
  const { now } = useApp()
  const [given, step] = view.split('/')
  const date = /^\d{4}-\d{2}-\d{2}$/.test(given) ? given : now.date
  return step === 'plan' ? <PlanNext key={date} date={date} /> : <LookBack key={date} date={date} />
}

function LookBack({ date }: { date: string }) {
  const { now, run } = useApp()
  const { toggleDone } = useBlockActions()
  const note = useNote(date)
  const day = useDay(date)
  if (!day || !note) return null
  const done = day.blocks.filter((b) => b.done)
  const left = day.blocks.filter((b) => !b.done)
  const list = (blocks: typeof done) => (
    <ul className="close-list">
      {blocks.map((b) => (
        <li key={b.id} data-done={b.done ? '' : undefined}>
          <Tick label={b.label} done={b.done} onToggle={() => void toggleDone(b)} />
          <span>{b.label}</span><small>{formatLength(b.lengthMin)}</small>
        </li>
      ))}
    </ul>
  )
  return (
    <>
      <Bar title={`Close ${date === now.date ? 'the day' : dayLabel(date, now.date)}`} />
      <main className="page close">
        <p className="close-date">{formatDate(date)}</p>
        {note.aim && <p className="aim">{note.aim}</p>}
        {date === now.date && <DueNow />}
        <section aria-label="Done">
          <h2>Done{done.length > 0 && <small>{formatLength(done.reduce((n, b) => n + b.lengthMin, 0))}</small>}</h2>
          {done.length ? list(done) : <p className="key">Nothing ticked yet.</p>}
        </section>
        {left.length > 0 && (
          <section aria-label="Not done">
            <h2>Not done</h2>
            {list(left)}
          </section>
        )}
        <section>
          <SavedText
            label="What did you accomplish?" value={note.won} lines={3} placeholder="A line or two is plenty."
            onSave={(won) => void run(setDayNote(date, { won }, now.date))}
          />
        </section>
        <a className="primary" href={`#close/${date}/plan`}>Plan {WEEKDAYS[weekday(addDays(date, 1))]}</a>
      </main>
    </>
  )
}
function PlanNext({ date }: { date: string }) {
  const { now, run, goDay, say } = useApp()
  const next = addDays(date, 1)
  const note = useNote(next)
  const templates = useRows('templates') ?? []
  const day = useDay(next)
  const finish = async () => {
    await run(setDayNote(date, { closed: true }, now.date))
    goDay(now.date)
    say(next === now.date ? 'The day is planned.' : `${WEEKDAYS[weekday(date)]} is closed. Rest well.`)
  }
  return (
    <>
      <Bar title={formatDate(next)}>
        <nav aria-label="Closing">
          <a className="bar-link" href={`#close/${date}`}>Back</a>
          <button type="button" className="primary" onClick={() => void finish()}>{next === now.date ? 'Start the day' : 'Close the day'}</button>
        </nav>
      </Bar>
      <Planner
        date={next}
        above={note && (
          <div className="next-day">
            <SavedText label="What kind of day do you want?" value={note.aim} placeholder="Calm, early, and the essay finished" onSave={(aim) => void run(setDayNote(next, { aim }, now.date))} />
            {templates.length > 0 && (
              <div className="chips" role="group" aria-label="Use a day template">
                {templates.map((t) => <button key={t.id} type="button" onClick={() => void run(applyTemplate(t.name, t.items, next))}>{t.name}</button>)}
              </div>
            )}
            {day && <p className="key">{day.blocks.length ? `${formatLength(day.blocks.reduce((n, b) => n + b.lengthMin, 0))} planned` : 'Nothing planned yet'}</p>}
          </div>
        )}
      />
    </>
  )
}
