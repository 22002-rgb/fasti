import { REMINDERS } from '../../shared/schedule'
import type { Repeat } from '../../shared/parse'
import { DAY_NAMES } from '../../shared/time'

const EVERY = [0, 1, 2, 3, 4, 5, 6]
/** The usual choices. No days means the weekday of the block itself. */
export const REPEATS: { key: string; label: string; value: Repeat | null }[] = [
  { key: '', label: 'Once', value: null },
  ...[1, 2, 3, 4].map((weeks) => ({
    key: `${weeks}:`, label: weeks === 1 ? 'Every week' : `Every ${weeks} weeks`, value: { weeks, days: null },
  })),
  { key: `1:${EVERY}`, label: 'Every day', value: { weeks: 1, days: EVERY } },
  { key: '1:0,1,2,3,4', label: 'Weekdays', value: { weeks: 1, days: [0, 1, 2, 3, 4] } },
]
export const repeatKey = (r: Repeat | null) => (r ? `${r.weeks}:${r.days ?? ''}` : '')
export const repeatLabel = (r: Repeat) =>
  REPEATS.find((x) => x.value?.days && x.key === repeatKey(r))?.label
  ?? `${r.weeks === 1 ? 'Every' : `Every ${r.weeks} weeks,`} ${r.days!.map((d) => DAY_NAMES[d]).join(', ')}`

const before = (m: number) =>
  m === 0 ? 'At the start' : m === 1440 ? '1 day before' : m === 60 ? '1 hour before' : m > 60 ? `${m / 60} hours before` : `${m} min before`
export const REMINDER_CHOICES: { value: number | null; label: string }[] =
  [{ value: null, label: 'No reminder' }, ...REMINDERS.map((value) => ({ value, label: before(value) }))]
