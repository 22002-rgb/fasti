import { useLiveQuery } from 'dexie-react-hooks'
import { DAY_END, DAY_START, formatTime } from '../../shared/time'
import { applyTemplate } from '../data/blocks'
import { DEFAULT_HOURS, getHours, setHours } from '../data/prefs'
import { blocksOn, change } from '../data/store'
import { useApp, useRows } from '../ui/app'
import { AddLine, Choice, Panel } from '../ui/fields'

const hourList = (from: number, to: number) =>
  Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60).map((m) => ({ value: m, label: formatTime(m) }))

/** The day's own menu: templates, and the hours it shows. */
export function DayCard({ date, onClose }: { date: string; onClose: () => void }) {
  const { run } = useApp()
  const hours = useLiveQuery(getHours) ?? DEFAULT_HOURS
  const blocks = useLiveQuery(() => blocksOn(date), [date]) ?? []
  const templates = useRows('templates') ?? []
  return (
    <Panel title="Day options" onClose={onClose}>
      <div className="form">
        {templates.length > 0 && (
          <div className="field" role="group" aria-label="Apply a day template">
            <span>Apply a day template</span>
            <div className="chips">
              {templates.map((t) => (
                <button key={t.id} type="button" onClick={() => { onClose(); void run(applyTemplate(t.name, t.items, date)) }}>{t.name}</button>
              ))}
            </div>
          </div>
        )}
        {blocks.length > 0 && (
          <AddLine
            label="Save this day as a template"
            button="Save"
            onAdd={(name) =>
              void run(change(`Saved ${name}`, null, (tx) =>
                tx.add('templates', {
                  name,
                  items: blocks.map(({ startMin, lengthMin, label, ink, activityId }) => ({
                    id: crypto.randomUUID(), startMin, lengthMin, label, ink, activityId,
                  })),
                })))}
          />
        )}
        <div className="pair">
          <Choice label="Day shows from" value={hours.from} options={hourList(DAY_START, hours.to - 60)} onChange={(from) => void run(setHours({ ...hours, from }))} />
          <Choice label="To" value={hours.to} options={hourList(hours.from + 60, DAY_END)} onChange={(to) => void run(setHours({ ...hours, to }))} />
        </div>
        <a href="#patterns" onClick={onClose}>Repeats and day templates</a>
      </div>
    </Panel>
  )
}
