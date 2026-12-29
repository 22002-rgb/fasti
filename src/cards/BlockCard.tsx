import { useLiveQuery } from 'dexie-react-hooks'
import type { Block } from '../../shared/records'
import { originOf } from '../../shared/ordo'
import { applyFromNow, changeBlock, deleteBlock, setDone } from '../data/blocks'
import { blocksOn } from '../data/store'
import { useApp, useRows } from '../ui/app'
import { InkField, Panel, SavedText, TimeFields } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { dayLabel } from '../../shared/time'
import { leftOff, More, PastSelf, Tick } from './ActivityCard'

/** Everything that can happen to a block, the same from every screen. */
export function useBlockActions() {
  const { run, open } = useApp()
  /** After a repeated block changes for one day, ask whether the change should carry on. */
  const askRepeat = (b: Block, removed = false) => {
    if (originOf(b.id)) open({ kind: 'repeat', id: b.id, label: b.label, date: b.date, removed })
  }
  return {
    edit: async (b: Block, fields: Partial<Block>, verb: string) => {
      const saved = await run(changeBlock(b, fields, verb))
      if (saved) askRepeat(b)
      return saved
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
  const { now } = useApp()
  const blocks = useLiveQuery(() => blocksOn(p.date), [p.date])
  const activities = useRows('activities')
  const { edit, remove, toggleDone } = useBlockActions()
  const block = blocks?.find((b) => b.id === p.id)
  if (!block || !blocks) return null
  const activity = activities?.find((a) => a.id === block.activityId)
  return (
    <Panel title={block.label} onClose={p.onClose} bare>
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
        />
        <InkField name="ink" ink={block.ink} onChange={(ink) => void edit(block, { ink }, 'Changed')} />
        {activity && <More key={activity.id} activity={activity} />}
        <div className="card-foot">
          <small>{dayLabel(block.date, now.date)}{originOf(block.id) && ', repeats'}</small>
          <button type="button" onClick={() => void remove(block)}><Icon name="trash" />Delete</button>
        </div>
      </div>
    </Panel>
  )
}

export function RepeatCard(p: { id: string; label: string; date: string; removed: boolean; onClose: () => void }) {
  const { run, now } = useApp()
  const fromTemplate = originOf(p.id)?.kind === 'template'
  return (
    <Panel title={`${p.label} repeats`} onClose={p.onClose}>
      <p>{p.removed ? 'Deleted' : 'Changed'} for {dayLabel(p.date, now.date)}. Just this one, or all from now?</p>
      <div className="pair">
        <button type="button" className="primary" onClick={p.onClose}>Just this one</button>
        <button
          type="button"
          onClick={() => {
            p.onClose()
            void run(applyFromNow(p.id, p.removed))
          }}
        >{fromTemplate ? 'Every day using this template' : 'All from now'}</button>
      </div>
    </Panel>
  )
}
