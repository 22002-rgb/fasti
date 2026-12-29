import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import type { Block } from '../../shared/records'
import { remindLabel } from '../../shared/schedule'
import { getUsualReminder } from '../data/prefs'
import { type PushState, pushState } from '../data/push'
import { RemindBox } from '../ui/typed'

/** One notification before the block starts. Left empty it follows the usual one from Settings. */
export function ReminderField(p: { block: Block; onChange: (remind: number | null) => void }) {
  const [device, setDevice] = useState<PushState | null>(null)
  const usual = useLiveQuery(getUsualReminder) ?? null
  const value = p.block.remind ?? null
  useEffect(() => void pushState().then(setDevice), [])
  return (
    <div>
      <RemindBox value={value} placeholder={usual === null ? 'None' : remindLabel(usual)} onChange={p.onChange} />
      {value !== null && value >= 0 && device !== null && device !== 'on' && (
        <p className="key">This device does not show notifications yet. <a href="#settings">Allow them</a></p>
      )}
    </div>
  )
}
