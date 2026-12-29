import type { ReactNode } from 'react'
import { originOf, repeatsOf } from '../../shared/ordo'
import type { Block } from '../../shared/records'
import { weekday } from '../../shared/time'
import { setRepeat, setRepeatEnd } from '../data/blocks'
import { useApp, useRows } from '../ui/app'
import { Choice } from '../ui/fields'
import { REPEATS, repeatLabel } from '../ui/repeats'

/** How often a block comes back. Changing it leaves earlier days as they were. */
export function RepeatField({ block, children }: { block: Block; children?: ReactNode }) {
  const { run, open } = useApp()
  const cycles = useRows('cycles')
  if (!cycles) return null
  if (originOf(block.id)?.kind === 'template')
    return <>{children}<p className="key">Comes from a day template. <a href="#patterns">Change it there</a></p></>
  const now = repeatsOf(block, cycles)
  if (now?.pattern)
    return <>{children}<p className="key">{repeatLabel(now)}, in {now.pattern}. <a href="#patterns">Change it there</a></p></>

  const day = weekday(block.date)
  const key = (weeks: number, days: number[]) => `${weeks}:${days}`
  const options = REPEATS
    .filter((r) => !r.value?.days || r.value.days.includes(day))
    .map((r) => (r.value ? { value: key(r.value.weeks, r.value.days ?? [day]), label: r.label } : { value: '', label: 'Never' }))
  const value = now ? key(now.weeks, now.days) : ''
  if (!options.some((o) => o.value === value)) options.push({ value, label: repeatLabel(now!) })

  const choose = async (next: string) => {
    const [weeks, days] = next.split(':')
    const { id, saved } = setRepeat(block, next ? { weeks: Number(weeks), days: days.split(',').map(Number) } : null)
    if (await run(saved)) open({ kind: 'block', id, date: block.date })
  }
  return (
    <div className="pair">
      <Choice label="Repeat" value={value} options={options} onChange={(v) => void choose(v)} />
      {now && (
        <label>
          Until
          <input type="date" min={block.date} value={now.until ?? ''} onChange={(e) => void run(setRepeatEnd(block, e.target.value || null))} />
        </label>
      )}
      {children}
    </div>
  )
}
