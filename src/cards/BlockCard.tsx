import { useLiveQuery } from 'dexie-react-hooks'
import { type Moved, nearestFit, overlaps, type Slot, squeezeIn, stretch } from '../../shared/layout'
import { originOf, repeatsOf } from '../../shared/ordo'
import type { Activity, Block } from '../../shared/records'
import { DAY_END, weekday } from '../../shared/time'
import {
  addBlock, blockFrom, changeBlock, deleteBlock, deleteFromNow, idAfterMove, makeUsual, moveBlock, setDone, setRepeat, setRepeatEnd, strays,
} from '../data/blocks'
import { blocksOn } from '../data/store'
import type { DragMode, Source } from '../plan/useBlockDrag'
import { useApp, useRows } from '../ui/app'
import { InkField, Panel, SavedText } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { repeatLabel } from '../ui/repeats'
import { DayBox, LengthBox, RepeatBox, TimeBox } from '../ui/typed'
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
  }
}

/** Changes save as you make them, and each can be undone. */
export function BlockCard(p: { id: string; date: string; onClose: () => void }) {
  const { open, say, run, phone } = useApp()
  const blocks = useLiveQuery(() => blocksOn(p.date), [p.date])
  const activities = useRows('activities')
  const cycles = useRows('cycles')
  const templates = useRows('templates')
  const { edit, move, remove, removeAll, toggleDone } = useBlockActions()
  const block = blocks?.find((b) => b.id === p.id)
  if (!block || !blocks || !cycles || !templates || !activities) return null

  const activity = activities.find((a) => a.id === block.activityId)
  const others = blocks.filter((b) => b.id !== block.id)
  const origin = originOf(block.id)
  const repeats = repeatsOf(block, cycles)
  const pattern = origin?.kind === 'template' ? 'a day template' : repeats?.pattern
  const plan = origin?.kind === 'template' ? templates.flatMap((t) => t.items) : cycles.find((c) => c.id === origin?.cycleId)?.items ?? []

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
        {!phone && (
          <>
            {pattern ? (
              <p className="key">{repeats ? `${repeatLabel(repeats)}, in ` : 'Comes from '}{pattern}. <a href={origin?.kind === 'template' ? '#patterns/days' : '#patterns/semester'}>Change it there</a></p>
            ) : (
              <div className="pair">
                <RepeatBox
                  value={repeats}
                  onChange={(r) => {
                    const { id, saved } = setRepeat(block, r && { weeks: r.weeks, days: r.days ?? [weekday(block.date)] })
                    void run(saved).then((ok) => ok && open({ kind: 'block', id, date: block.date }))
                  }}
                />
                {repeats && <DayBox label="Until" optional placeholder="No end" value={repeats.until} onChange={(until) => void run(setRepeatEnd(block, until))} />}
              </div>
            )}
            {origin && strays(block, plan) && (
              <p className="usual">
                <span>Changed for this day only</span>
                <button type="button" onClick={() => void run(makeUsual(block)).then((ok) => ok && p.onClose())}>Make it the usual</button>
              </p>
            )}
            <div className="pair">
              <ReminderField block={block} onChange={(remind) => void edit(block, { remind }, 'Changed')} />
              <InkField name="ink" ink={block.ink} onChange={(ink) => void edit(block, { ink }, 'Changed')} />
            </div>
          </>
        )}
        <div className="card-foot">
          <button type="button" onClick={() => void remove(block)}><Icon name="trash" />{origin ? 'Delete this one' : 'Delete'}</button>
          {origin && !phone && <button type="button" onClick={() => void removeAll(block)}>Delete all from now</button>}
        </div>
      </div>
    </Panel>
  )
}
