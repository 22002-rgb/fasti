import { useLiveQuery } from 'dexie-react-hooks'
import { endOf, type Moved, nearestFit, overlaps, type Slot, squeezeIn, stretch } from '../../shared/layout'
import { BOOK } from '../../shared/books'
import { originOf } from '../../shared/ordo'
import type { Activity, Block } from '../../shared/records'
import { DAY_END } from '../../shared/time'
import {
  addBlock, blockFrom, changeBlock, deleteBlock, deleteFromNow, earlyEnd, finishEarly, idAfterMove, moveBlock, setDone,
} from '../data/blocks'
import { blocksOn } from '../data/store'
import type { DragMode, Source } from '../plan/useBlockDrag'
import { useApp, useRows } from '../ui/app'
import { Panel, SavedText } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { DayBox, LengthBox, TimeBox } from '../ui/typed'
import { TaskView, Tick } from './ActivityCard'
import { ReminderField } from './ReminderField'

/** Everything that can happen to a block, the same from every screen. A change is for that day alone. */
export function useBlockActions() {
  const { run, open, now } = useApp()
  const edit = (b: Block, fields: Partial<Block>, verb: string, moved?: Moved[]) => run(changeBlock(b, fields, verb, moved))
  /** Gives the block's id afterwards, or null if it did not move. */
  const move = async (b: Block, to: Slot & { date: string }) => {
    const id = idAfterMove(b, to.date)
    return (await run(moveBlock(b, to, id, now.date))) ? id : null
  }
  return {
    edit,
    move,
    /** Something let go on the timeline: a task from the list, or a block moved or stretched. */
    drop: async (source: Source, to: Slot & { date: string }, mode: DragMode, moved: Moved[], blocks: Block[], activities: Activity[]) => {
      if (source.startMin === null) {
        if (source.id.startsWith(BOOK)) return run(addBlock({ ...to, label: source.label, activityId: source.id, done: false }))
        const a = activities.find((x) => x.id === source.id)
        return a ? run(addBlock(blockFrom(a, to.date, to.startMin, to.lengthMin))) : false
      }
      const b = blocks.find((x) => x.id === source.id)
      if (!b) return false
      if (b.date !== to.date) return (await move(b, to)) !== null
      return edit(b, { startMin: to.startMin, lengthMin: to.lengthMin }, mode === 'move' ? 'Moved' : 'Changed', moved)
    },
    remove: (b: Block) => {
      open(null)
      return run(deleteBlock(b))
    },
    removeAll: (b: Block) => {
      open(null)
      return run(deleteFromNow(b))
    },
    toggleDone: (b: Block) => run(setDone(b, !b.done)),
    /** Ends what is on now, and moves whatever comes straight after up to meet it. */
    early: (b: Block, blocks: Block[]) => {
      const end = earlyEnd(b, now.minute)
      const next = blocks.find((x) => x.startMin >= endOf(b))
      return end === null ? undefined : run(finishEarly(b, next?.done ? undefined : next, end))
    },
  }
}

/** Changes save as you make them, and each can be undone. */
export function BlockCard(p: { id: string; date: string; onClose: () => void }) {
  const { open, say, phone, now } = useApp()
  const blocks = useLiveQuery(() => blocksOn(p.date), [p.date])
  const activities = useRows('activities')
  const templates = useRows('templates')
  const { edit, move, remove, removeAll, toggleDone, early } = useBlockActions()
  const block = blocks?.find((b) => b.id === p.id)
  if (!block || !blocks || !templates || !activities) return null

  // One typed straight onto the day still shows the task it names.
  const activity = activities.find((a) => a.id === block.activityId)
    ?? (block.activityId ? undefined : activities.find((a) => a.doneAt === null && a.title.toLowerCase() === block.label.toLowerCase()))
  const others = blocks.filter((b) => b.id !== block.id)
  const origin = originOf(block.id)
  const type = origin?.kind === 'type' ? templates.find((t) => t.items.some((i) => i.id === origin.itemId)) : undefined

  const goTo = async (date: string) => {
    const startMin = nearestFit(await blocksOn(date), block.startMin, block.lengthMin)
    if (startMin === null) return say('No gap that long on that day.')
    const id = await move(block, { date, startMin, lengthMin: block.lengthMin })
    if (id && !origin) open({ kind: 'block', id, date })
  }
  const start = (wanted: number) => {
    const startMin = Math.min(wanted, DAY_END - block.lengthMin)
    const slot = { startMin, lengthMin: block.lengthMin }
    if (!others.some((o) => overlaps(o, slot))) return void edit(block, slot, 'Moved')
    const moved = squeezeIn(others, slot)
    if (moved) return void edit(block, slot, 'Moved', moved)
    const free = nearestFit(others, startMin, block.lengthMin)
    if (free === null) say('No gap that long on this day.')
    else void edit(block, { startMin: free }, 'Moved')
  }
  const length = (wanted: number) => {
    const { slot, moved } = stretch(others, block, 'end', block.startMin + wanted)
    void edit(block, { lengthMin: slot.lengthMin }, 'Changed', moved)
  }

  return (
    <Panel title={block.label} onClose={p.onClose} bare low>
      <div className="form">
        <div className="card-title">
          <Tick label={block.label} done={block.done} onToggle={() => void toggleDone(block)} />
          {activity || phone
            ? <h2>{block.label}</h2>
            : <SavedText label="Title" hideLabel value={block.label} required onSave={(label) => void edit(block, { label }, 'Renamed')} />}
        </div>
        {activity && <TaskView key={activity.id} activity={activity} />}
        <div className={phone ? 'pair' : 'trio'}>
          {!phone && <DayBox past value={block.date} onChange={(d) => d && d !== block.date && void goTo(d)} />}
          <TimeBox value={block.startMin} onChange={start} />
          <LengthBox value={block.lengthMin} onChange={length} />
        </div>
        {!phone && <ReminderField block={block} onChange={(remind) => void edit(block, { remind }, 'Changed')} />}
        {!phone && block.activityId?.startsWith(BOOK) && <p className="key"><a href={`#reading/${block.activityId.slice(BOOK.length)}`} onClick={p.onClose}>Open the book</a></p>}
        {!phone && type && <p className="key">Part of <a href={`#days/${type.id}`}>{type.name}</a>. A change here is for this day only.</p>}
        <div className="card-foot">
          {block.date === now.date && earlyEnd(block, now.minute) !== null && (
            <button type="button" onClick={() => void early(block, blocks)}><Icon name="check" />Finish early</button>
          )}
          <button type="button" onClick={() => void remove(block)}><Icon name="trash" />{origin?.kind === 'cycle' ? 'Delete this one' : 'Delete'}</button>
          {origin?.kind === 'cycle' && !phone && <button type="button" onClick={() => void removeAll(block)}>Delete all from now</button>}
        </div>
      </div>
    </Panel>
  )
}
