import type { Repeat } from '../../shared/parse'
import { DAY_NAMES } from '../../shared/time'

/** A repeat in the words `readRepeat` understands. */
export function repeatLabel({ weeks, days }: Repeat) {
  if (weeks === 1 && days?.length === 7) return 'Every day'
  if (weeks === 1 && `${days}` === '0,1,2,3,4') return 'Weekdays'
  const names = (days ?? []).map((d) => DAY_NAMES[d]).join(', ')
  if (weeks === 1) return names ? `Every ${names}` : 'Every week'
  return `Every ${weeks} weeks${names && `, ${names}`}`
}
