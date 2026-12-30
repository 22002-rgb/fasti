import { useDay } from '../today/Planner'
import { DaySheet } from '../today/Todo'
import { useApp, usePage, useRows } from '../ui/app'
import { Panel } from '../ui/fields'
import { TaskCard, TaskPeek } from './ActivityCard'
import { BlockCard } from './BlockCard'
import { DayCard } from './DayCard'
import { ListsCard } from './ListsCard'

function Sheet({ date }: { date: string }) {
  const day = useDay(date)
  return day && <DaySheet date={date} blocks={day.blocks} />
}

/** Shows whichever card is open, over any screen. */
export function Cards() {
  const { card, open } = useApp()
  const { page } = usePage()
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
    case 'sheet': return <Panel title="Left today" onClose={close} bare><Sheet date={card.date} /></Panel>
    case 'day': return <DayCard key={card.date} date={card.date} onClose={close} />
    case 'lists': return <ListsCard onClose={close} />
  }
}
