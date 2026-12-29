import { useLiveQuery } from 'dexie-react-hooks'
import { nearestFit, type Slot } from '../../shared/layout'
import type { Activity, Block, Campaign } from '../../shared/records'
import { originOf } from '../../shared/ordo'
import { addBlock, applyFromNow, blockFrom, changeBlock, deleteBlock, idAfterMove, linkGoal, moveBlock, setDone } from '../data/blocks'
import { blocksOn } from '../data/store'
import { useApp, useRows, useTabs } from '../ui/app'
import { Choice, InkField, Panel, SavedText, TimeFields } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { addDays, dayLabel } from '../../shared/time'
import type { DragMode, Source } from '../plan/useBlockDrag'
import { leftOff, More, newActivity, PastSelf, Tick } from './ActivityCard'
import { ReminderField } from './ReminderField'
import { RepeatField } from './RepeatField'

/** Everything that can happen to a block, the same from every screen. */
export function useBlockActions() {
  const { run, open, now } = useApp()
  /** After a repeated block changes for one day, ask whether the change should carry on. */
  const askRepeat = (b: Block, removed = false) => {
    if (originOf(b.id)) open({ kind: 'repeat', id: b.id, label: b.label, date: b.date, removed })
  }
  const edit = async (b: Block, fields: Partial<Block>, verb: string) => {
    const saved = await run(changeBlock(b, fields, verb))
    if (saved) askRepeat(b)
    return saved
  }
  /** Gives the block's id afterwards, or null if it did not move. */
  const move = async (b: Block, to: Slot & { date: string }) => {
    const id = idAfterMove(b, to.date)
    if (!(await run(moveBlock(b, to, id, now.date)))) return null
    if (originOf(b.id)?.kind === 'cycle')
      open({ kind: 'repeat', id: b.id, label: b.label, date: b.date, removed: false, movedTo: { id, date: to.date } })
    return id
  }
  return {
    askRepeat,
    edit,
    move,
    /** Something let go on the timeline: a to-do from the list, or a block moved or resized. */
    drop: async (source: Source, to: Slot & { date: string }, mode: DragMode, blocks: Block[], activities: Activity[]) => {
      if (source.startMin === null) {
        const a = activities.find((x) => x.id === source.id)
        return a ? run(addBlock(blockFrom(a, to.date, to.startMin, to.lengthMin))) : false
      }
      const b = blocks.find((x) => x.id === source.id)
      if (!b) return false
      if (b.date !== to.date) return (await move(b, to)) !== null
      return edit(b, { startMin: to.startMin, lengthMin: to.lengthMin }, mode === 'move' ? 'Moved' : 'Resized')
    },
    remove: async (b: Block) => {
      open(null)
      if (await run(deleteBlock(b))) askRepeat(b, true)
    },
    toggleDone: (b: Block) =>
      run(setDone(b, !b.done), !b.done && b.activityId ? leftOff(b.activityId, open) : undefined),
  }
}

/** Changes save as you make them, and each can be undone. */
export function BlockCard(p: { id: string; date: string; onClose: () => void }) {
  const { now, open, say, run } = useApp()
  const blocks = useLiveQuery(() => blocksOn(p.date), [p.date])
  const activities = useRows('activities')
  const { edit, move, remove, toggleDone, askRepeat } = useBlockActions()
  const campaigns = useRows('campaigns') ?? []
  const tabs = useTabs() ?? []
  const block = blocks?.find((b) => b.id === p.id)
  if (!block || !blocks) return null
  const activity = activities?.find((a) => a.id === block.activityId)
  const goals = campaigns.filter((c) => c.status === 'active')
  const tab = tabs.find((t) => !t.must) ?? tabs[0]
  /** Its hours count towards the goal once it is finished. */
  const count = async (goal: Campaign) => {
    if (await run(linkGoal(block, goal, newActivity(block.label, tab.id, false)))) askRepeat(block)
  }
  const goTo = async (date: string) => {
    const startMin = nearestFit(await blocksOn(date), block.startMin, block.lengthMin)
    if (startMin === null) return say('No gap that long on that day.')
    const id = await move(block, { date, startMin, lengthMin: block.lengthMin })
    if (id && !originOf(block.id)) open({ kind: 'block', id, date })
  }
  const dates = Array.from({ length: 42 }, (_, i) => addDays(now.date, i - 7))
  if (!dates.includes(block.date)) dates.unshift(block.date)
  return (
    <Panel title={block.label} onClose={p.onClose} bare low>
      <div className="form">
        <div className="card-title">
          <Tick label={block.label} done={block.done} onToggle={() => void toggleDone(block)} />
          <SavedText label="Title" hideLabel value={block.label} required onSave={(label) => void edit(block, { label }, 'Renamed')} />
        </div>
        {activity && <PastSelf activity={activity} />}
        <TimeFields
          others={blocks.filter((b) => b.id !== block.id)}
          slot={block}
          onChange={(s) => void edit(block, s, s.startMin === undefined ? 'Resized' : 'Moved')}
        >
          <Choice label="Day" value={block.date} options={dates.map((d) => ({ value: d, label: dayLabel(d, now.date) }))} onChange={(d) => void goTo(d)} />
        </TimeFields>
        <RepeatField block={block}>
          <ReminderField block={block} onChange={(remind) => void edit(block, { remind }, 'Changed')} />
        </RepeatField>
        <InkField name="ink" ink={block.ink} onChange={(ink) => void edit(block, { ink }, 'Changed')} />
        {activity ? <More key={activity.id} activity={activity} /> : goals.length > 0 && tab && (
          <Choice
            label="Goal"
            value=""
            options={[{ value: '', label: 'None' }, ...goals.map((c) => ({ value: c.id, label: c.title }))]}
            onChange={(id) => void count(goals.find((c) => c.id === id)!)}
          />
        )}
        <div className="card-foot">
          <span />
          <button type="button" onClick={() => void remove(block)}><Icon name="trash" />Delete</button>
        </div>
      </div>
    </Panel>
  )
}

export function RepeatCard(p: { id: string; label: string; date: string; removed: boolean; movedTo?: { id: string; date: string }; onClose: () => void }) {
  const { run, now } = useApp()
  const fromTemplate = originOf(p.id)?.kind === 'template'
  return (
    <Panel title={`${p.label} repeats`} onClose={p.onClose}>
      <p>{p.movedTo ? `Moved to ${dayLabel(p.movedTo.date, now.date)}` : `${p.removed ? 'Deleted' : 'Changed'} for ${dayLabel(p.date, now.date)}`}. Just this one, or all from now?</p>
      <div className="pair">
        <button type="button" className="primary" onClick={p.onClose}>Just this one</button>
        <button
          type="button"
          onClick={() => {
            p.onClose()
            void run(applyFromNow(p.id, p.removed, p.movedTo?.id))
          }}
        >{fromTemplate ? 'Every day using this template' : 'All from now'}</button>
      </div>
    </Panel>
  )
}
