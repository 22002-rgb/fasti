import { useLiveQuery } from 'dexie-react-hooks'
import { endOf, type Moved, type Slot } from '../../shared/layout'
import { originOf } from '../../shared/ordo'
import type { Activity, Block, Part } from '../../shared/records'
import {
  addBlock, blockFrom, changeBlock, deleteBlock, deleteFromNow, earlyEnd, finishEarly, idAfterMove, moveBlock, setDone,
} from '../data/blocks'
import { setPart } from '../data/groups'
import { blocksOn } from '../data/store'
import type { DragMode, Source } from '../plan/useBlockDrag'
import { useApp, useRows } from '../ui/app'
import { Panel, SavedText } from '../ui/fields'
import { Icon } from '../ui/Icon'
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
    setParts: (b: Block, parts: Part[]) => run(changeBlock(b, { parts }, 'Changed')),
    tickPart: (b: Block, p: Part) => run(setPart(b, p, !p.done)),
    /** Ends what is on now, and moves whatever comes straight after up to meet it. */
    early: (b: Block, blocks: Block[]) => {
      const end = earlyEnd(b, now.minute)
      const next = blocks.find((x) => x.startMin >= endOf(b))
      return end === null ? undefined : run(finishEarly(b, next?.done ? undefined : next, end))
    },
  }
}

/** Changes save as you make them, and each can be undone. When it is and for how long is set by dragging. */
export function BlockCard(p: { id: string; date: string; onClose: () => void }) {
  const { phone, now } = useApp()
  const blocks = useLiveQuery(() => blocksOn(p.date), [p.date])
  const activities = useRows('activities')
  const templates = useRows('templates')
  const { edit, remove, removeAll, toggleDone, tickPart, early } = useBlockActions()
  const block = blocks?.find((b) => b.id === p.id)
  if (!block || !blocks || !templates || !activities) return null

  // One typed straight onto the day still shows the task it names.
  const activity = activities.find((a) => a.id === block.activityId)
    ?? (block.activityId ? undefined : activities.find((a) => a.doneAt === null && a.title.toLowerCase() === block.label.toLowerCase()))
  const origin = originOf(block.id)
  const type = origin?.kind === 'type' ? templates.find((t) => t.items.some((i) => i.id === origin.itemId)) : undefined

  return (
    <Panel title={block.label} onClose={p.onClose} bare low>
      <div className="form">
        <div className="card-title">
          <Tick label={block.label} done={block.done} onToggle={() => void toggleDone(block)} />
          {activity || phone
            ? <h2>{block.label}</h2>
            : <SavedText label="Title" hideLabel value={block.label} required onSave={(label) => void edit(block, { label }, 'Renamed')} />}
        </div>
        {activity && <TaskView key={activity.id} activity={activity} parts={block.parts} onTick={(p) => void tickPart(block, p)} />}
        {!phone && <ReminderField block={block} onChange={(remind) => void edit(block, { remind }, 'Changed')} />}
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
