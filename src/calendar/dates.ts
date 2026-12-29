import { addDays, mondayOf, shortDate } from '../../shared/time'

export type View = 'week' | 'month' | 'year'

export const monthName = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
/** The first of the month that is `n` months from a date. */
export function addMonths(d: string, n: number) {
  const [y, m] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10)
}

/** The first and last days a view shows. */
export function span(view: View, at: string): [string, string] {
  if (view === 'week') return [mondayOf(at), addDays(mondayOf(at), 6)]
  if (view === 'month') return [mondayOf(addMonths(at, 0)), addDays(mondayOf(addDays(addMonths(at, 1), -1)), 6)]
  return [`${at.slice(0, 4)}-01-01`, `${at.slice(0, 4)}-12-31`]
}

export function titleOf(view: View, at: string) {
  if (view === 'year') return at.slice(0, 4)
  if (view === 'month') return `${monthName(at)} ${at.slice(0, 4)}`
  const [from, to] = span('week', at)
  return from.slice(0, 7) === to.slice(0, 7)
    ? `${Number(from.slice(8))} to ${Number(to.slice(8))} ${monthName(to)}`
    : `${shortDate(from)} to ${shortDate(to)}`
}
