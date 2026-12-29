import type { Activity } from '../../shared/records'
import { placeEarliest } from '../data/blocks'
import { getHours } from '../data/prefs'
import { useApp, useRows, useWide } from '../ui/app'
import { Panel, SavedText } from '../ui/fields'
import { Habits, HabitCard, MarkCard } from '../today/Habits'
import { ActivityCard, DueField, useSaveActivity } from './ActivityCard'
import { BlockCard, RepeatCard } from './BlockCard'
import { DayCard } from './DayCard'
import { ListsCard } from './ListsCard'

/** Puts a to-do in the next gap of the day on screen, or of the days given. */
export function usePlace(dates?: string[]) {
  const { run, now, date, goDay } = useApp()
  return async (a: Activity) =>
    run(placeEarliest(a, dates ?? [date], now, (await getHours()).from), dates ? undefined : { label: 'Show', run: () => goDay(date) })
}

function LeftOff({ activity: a, onClose }: { activity: Activity; onClose: () => void }) {
  const save = useSaveActivity(a)
  return (
    <Panel title={a.title} onClose={onClose}>
      <div className="form">
        <SavedText label="Where did you leave off?" value={a.leftOff} focus onSave={(text) => save({ leftOff: text })} onEnter={onClose} />
      </div>
    </Panel>
  )
}

function Due({ activity: a, onClose }: { activity: Activity; onClose: () => void }) {
  const save = useSaveActivity(a)
  return (
    <Panel title={a.title} onClose={onClose}>
      <DueField value={a.dueDate} onChange={(dueDate) => { save({ dueDate }); onClose() }} />
    </Panel>
  )
}

/** Shows whichever card is open, over any screen. */
export function Cards() {
  const { card, open } = useApp()
  const wide = useWide()
  const activities = useRows('activities') ?? []
  const place = usePlace()
  const close = () => open(null)
  if (!card) return null
  const activity = 'id' in card ? activities.find((a) => a.id === card.id) : undefined
  switch (card.kind) {
    case 'block': return <BlockCard key={card.id} id={card.id} date={card.date} onClose={close} />
    case 'activity':
      return activity && (
        <ActivityCard
          key={activity.id}
          activity={activity}
          onPlace={() => void place(activity).then((ok) => ok && close())}
          onClose={close}
        />
      )
    case 'left-off': return activity && <LeftOff key={activity.id} activity={activity} onClose={close} />
    case 'due': return activity && <Due key={activity.id} activity={activity} onClose={close} />
    case 'repeat': return <RepeatCard key={card.id} {...card} onClose={close} />
    case 'mark': return <MarkCard key={`${card.habitId}${card.time}`} {...card} onClose={() => (wide ? close() : open({ kind: 'habits', date: card.date }))} />
    case 'habit': return <HabitCard key={card.id} id={card.id} onClose={close} />
    case 'habits': return <Panel title="Habits" onClose={close}><Habits date={card.date} /></Panel>
    case 'day': return <DayCard key={card.date} date={card.date} onClose={close} />
    case 'lists': return <ListsCard onClose={close} />
  }
}
