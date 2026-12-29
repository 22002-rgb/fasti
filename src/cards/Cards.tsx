import { HabitCard, Habits, MarkCard } from '../today/Habits'
import { useApp, usePage, useRows, useWide } from '../ui/app'
import { Panel } from '../ui/fields'
import { TaskCard, TaskPeek } from './ActivityCard'
import { BlockCard } from './BlockCard'
import { DayCard } from './DayCard'
import { ListsCard } from './ListsCard'

/** Shows whichever card is open, over any screen. */
export function Cards() {
  const { card, open } = useApp()
  const { page } = usePage()
  const wide = useWide()
  const activities = useRows('activities') ?? []
  const close = () => open(null)
  if (!card) return null
  switch (card.kind) {
    case 'block': return <BlockCard key={card.id} id={card.id} date={card.date} onClose={close} />
    case 'activity': {
      const activity = activities.find((a) => a.id === card.id)
      const Card = page === 'tasks' ? TaskCard : TaskPeek
      return activity && <Card key={activity.id} activity={activity} onClose={close} />
    }
    case 'mark': return <MarkCard key={`${card.habitId}${card.time}`} {...card} onClose={() => (wide ? close() : open({ kind: 'habits', date: card.date }))} />
    case 'habit': return <HabitCard key={card.id} id={card.id} onClose={close} />
    case 'habits': return <Panel title="Habits" onClose={close}><Habits date={card.date} /></Panel>
    case 'day': return <DayCard key={card.date} date={card.date} onClose={close} />
    case 'lists': return <ListsCard onClose={close} />
  }
}
