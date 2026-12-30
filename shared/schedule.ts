import { readingOn } from './books'
import { type Daily, mustKept, mustsOn } from './daily'
import { endOf } from './layout'
import type { Block } from './records'
import { addDays, DAY_START, formatLength, formatTime } from './time'

/** The local calendar date and minute for a moment in a time zone. */
export function localIn(timeZone: string, at: number): { date: string; minute: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit',
    }).formatToParts(at).map((p) => [p.type, p.value]),
  )
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  }
}

/** The moment a minute of a Fasti day happens in a time zone. Minutes may pass midnight. */
export function momentOf(timeZone: string, date: string, minute: number): number {
  const day = addDays(date, Math.floor(minute / 1440))
  const want = Date.parse(`${day}T00:00:00Z`) + (minute % 1440) * 60_000
  let guess = want
  // Two passes settle the offset, including either side of a clock change.
  for (let i = 0; i < 2; i++) {
    const got = localIn(timeZone, guess)
    guess += want - (Date.parse(`${got.date}T00:00:00Z`) + got.minute * 60_000)
  }
  return guess
}

/** What a device shows. A new one with the same tag takes the place of the last. */
export interface Notice {
  at: number
  title: string
  body: string
  tag: string
  /** The day to open when it is pressed. */
  date?: string
  /** Set when all that is left can be answered from the notification itself. */
  checkin?: { date: string; many: boolean }
}

/** The Fasti day of a moment in a time zone. */
export const dayIn = (timeZone: string, at: number) => localIn(timeZone, at - DAY_START * 60_000).date

/** The pref that holds when to say what is left of the day. Null is never. */
export const DAILY_PREF = 'daily'
export const DAILY_TIME = 21 * 60

/** One a day, at the chosen time, naming whatever is still left of it. None once nothing is. */
export function dailyNotices(daily: Daily, timeZone: string, from: number, to: number, minute: number | null): Notice[] {
  if (minute === null) return []
  const out: Notice[] = []
  for (const date of remindDates(timeZone, from, to)) {
    const at = momentOf(timeZone, date, minute)
    if (at <= from || at > to) continue
    const musts = mustsOn(date, date, daily).filter((m) => !mustKept(m, date, daily))
    const reading = readingOn(daily.books, date).filter((r) => r.read < r.share)
    const left = [...musts.map((m) => m.title), ...reading.map((r) => `${r.title} ${formatLength(r.share - r.read)}`)]
    if (!left.length) continue
    out.push({
      at, date, tag: 'daily', title: `${left.length} left today`,
      body: left.join(', '),
      ...(!reading.length && musts.every((m) => m.vow) && { checkin: { date, many: left.length > 1 } }),
    })
  }
  return out
}

/** The pref that holds the reminder every block gets unless it says otherwise. */
export const REMIND_PREF = 'remind'

/** A reminder in words, such as "10m before". */
export const remindLabel = (m: number) =>
  m < 0 ? 'Never' : m === 0 ? 'At the start' : m >= A_DAY ? '1 day before' : `${formatLength(m)} before`
const A_DAY = 1440

/** The days whose blocks could remind you after `from` and up to `to`. */
export function remindDates(timeZone: string, from: number, to: number): string[] {
  const out: string[] = []
  const last = addDays(localIn(timeZone, to).date, 2)
  for (let d = addDays(localIn(timeZone, from).date, -1); d <= last; d = addDays(d, 1)) out.push(d)
  return out
}

/** Reminders for blocks, unless they are finished. `usual` applies to those that do not say. */
export function blockNotices(blocks: Block[], timeZone: string, from: number, to: number, usual: number | null = null): Notice[] {
  const out: Notice[] = []
  for (const b of blocks) {
    const remind = b.remind ?? usual ?? -1
    if (remind < 0 || b.done) continue
    // A day before means the same time on the clock, even if the clocks change that night.
    const dayBefore = remind >= A_DAY
    const at = momentOf(timeZone, dayBefore ? addDays(b.date, -1) : b.date, b.startMin) - (dayBefore ? 0 : remind * 60_000)
    if (at <= from || at > to) continue
    out.push({
      at, title: b.label, tag: `${b.date} ${b.startMin}`,
      date: b.date,
      body: `${dayBefore ? 'Tomorrow' : remind ? `In ${formatLength(remind)}` : 'Now'} · ${formatTime(b.startMin)} to ${formatTime(endOf(b))}`,
    })
  }
  return out.sort((a, b) => a.at - b.at)
}
