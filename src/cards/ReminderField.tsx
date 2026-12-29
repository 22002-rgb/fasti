import { useEffect, useState } from 'react'
import type { Block } from '../../shared/records'
import { type PushState, pushState } from '../data/push'
import { useRows, useTabs } from '../ui/app'
import { Choice } from '../ui/fields'
import { REMINDER_CHOICES } from '../ui/repeats'

/** Things on a Must list never notify, so their blocks offer no reminder. */
export function useIsMust() {
  const must = new Set((useTabs() ?? []).filter((t) => t.must).map((t) => t.id))
  const activities = useRows('activities') ?? []
  return (activityId: string | null) => activities.some((a) => a.id === activityId && must.has(a.tabId))
}

/** One notification before the block starts, off unless chosen. */
export function ReminderField(p: { block: Block; onChange: (remind: number | null) => void }) {
  const [device, setDevice] = useState<PushState | null>(null)
  const isMust = useIsMust()
  const value = p.block.remind ?? null
  useEffect(() => void pushState().then(setDevice), [])
  if (isMust(p.block.activityId)) return null
  return (
    <>
      <Choice label="Reminder" value={String(value)} options={REMINDER_CHOICES.map((r) => ({ value: String(r.value), label: r.label }))} onChange={(v) => p.onChange(v === 'null' ? null : Number(v))} />
      {value !== null && device !== null && device !== 'on' && (
        <p className="key wide">This device does not show notifications yet. <a href="#settings">Allow them</a></p>
      )}
    </>
  )
}
