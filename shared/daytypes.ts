import type { CalendarEvent, Pref } from './records'
import { addDays, DAY_NAMES, daysBetween, shortDate, weekday } from './time'

/** How often some days come round. */
export interface Every {
  unit: 'day' | 'week' | 'month'
  every: number
  /** For months: the same date, or the same weekday, such as the third Tuesday. */
  by?: 'date' | 'weekday'
}
/** "These days, every so often, are this kind of day." Kept as the pref "rule|id". */
export interface DayRule extends Every {
  id: string
  /** The day type, or empty for a plain day. */
  typeId: string
  /** The days it was set on. Each comes round from there. */
  dates: string[]
  until: string | null
  /** When it was set, as the latest wins. */
  made: number
}
export interface DayTypes {
  rules: DayRule[]
  /** Days set by hand, which win over any rule. Kept as the prefs "kind|date". */
  picks: Map<string, string>
}

export const RULE = 'rule|'
export const PICK = 'kind|'
export function dayTypesOf(prefs: Pref[]): DayTypes {
  const live = prefs.filter((p) => p.deletedAt === null)
  return {
    rules: live.filter((p) => p.id.startsWith(RULE)).map((p) => ({ ...(p.value as DayRule), id: p.id.slice(RULE.length) }))
      .sort((a, b) => b.made - a.made || (a.id < b.id ? 1 : -1)),
    picks: new Map(live.filter((p) => p.id.startsWith(PICK)).map((p) => [p.id.slice(PICK.length), p.value as string])),
  }
}

const dayOf = (d: string) => Number(d.slice(8))
const monthOf = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7))
const isLast = (d: string) => addDays(d, 7).slice(0, 7) !== d.slice(0, 7)
const nth = (d: string) => Math.ceil(dayOf(d) / 7)

/** Whether two days are the same one coming round again. */
function meets(from: string, date: string, r: Every): boolean {
  if (date < from) return false
  if (r.unit !== 'month') return daysBetween(from, date) % (r.every * (r.unit === 'week' ? 7 : 1)) === 0
  if ((monthOf(date) - monthOf(from)) % r.every) return false
  if (r.by === 'weekday') return weekday(date) === weekday(from) && (nth(from) === 5 ? isLast(date) : nth(date) === nth(from))
  // The 31st falls on the last day of a shorter month.
  const end = addDays(date, 1).slice(0, 7) !== date.slice(0, 7)
  return dayOf(date) === dayOf(from) || (end && dayOf(from) > dayOf(date))
}
export const runsOn = (r: DayRule, date: string) =>
  (r.until === null || date <= r.until) && r.dates.some((d) => meets(d, date, r))

/** Keeps one of each, so four Saturdays picked "every week" are one Saturday. */
export function anchors(dates: string[], every: Every): string[] {
  const out: string[] = []
  for (const d of [...dates].sort()) if (!out.some((o) => meets(o, d, every))) out.push(d)
  return out
}

export const isHoliday = (date: string, events: CalendarEvent[]) =>
  events.some((e) => e.deletedAt === null && e.kind === 'holiday' && e.startDate <= date && date <= e.endDate)

export const ruleOn = (date: string, rules: DayRule[]) => rules.find((r) => runsOn(r, date))
/** The type of a day, or null for a plain one. By hand, then holidays, then the latest rule. */
export function typeOn(date: string, types: DayTypes, events: CalendarEvent[]): string | null {
  const pick = types.picks.get(date)
  if (pick !== undefined) return pick || null
  if (isHoliday(date, events)) return null
  return ruleOn(date, types.rules)?.typeId || null
}

const AHEAD = 400
/** Rules that others now cover completely, so they would only sit in the list. */
export function coveredRules(rules: DayRule[], today: string): DayRule[] {
  const runs = new Set<DayRule>()
  const wins = new Set<DayRule>()
  for (let i = 0; i < AHEAD; i++) {
    const date = addDays(today, i)
    const on = rules.filter((r) => runsOn(r, date))
    for (const r of on) runs.add(r)
    if (on[0]) wins.add(on[0])
  }
  return rules.filter((r) => runs.has(r) && !wins.has(r))
}

const ORDER = ['first', 'second', 'third', 'fourth', 'last']
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`
export const listed = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] ?? '')

export const everyLabel = ({ unit, every }: Every) => (every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`)
/** Which days a rule means, such as "Every 2 weeks on Tue and Thu". */
export function ruleLabel(r: Pick<DayRule, 'unit' | 'every' | 'by' | 'dates'>): string {
  const dates = [...r.dates].sort()
  const head = everyLabel(r)
  if (r.unit === 'day') return r.every === 1 ? head : `${head} from ${listed(dates.map(shortDate))}`
  if (r.unit === 'month')
    return `${head} on the ${listed([...new Set(dates.map((d) => (r.by === 'weekday' ? `${ORDER[nth(d) - 1]} ${DAY_NAMES[weekday(d)]}` : ordinal(dayOf(d)))))])}`
  const days = [...new Set(dates.map(weekday))].sort()
  if (r.every > 1) return `${head} on ${listed(days.map((d) => DAY_NAMES[d]))}`
  return days.length === 7 ? 'Every day' : `${days.join() === '0,1,2,3,4' ? 'Weekdays' : `Every ${listed(days.map((d) => DAY_NAMES[d]))}`}`
}
