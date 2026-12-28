import type { Checkin, Vow } from './records'
import { addDays, formatTime } from './time'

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

export interface Reminder {
  at: number
  date: string
  time: number
  vows: Vow[]
}

/** One reminder for each check-in time after `from` and up to `to`, covering every vow due. */
export function remindersBetween(
  vows: Vow[], checkins: Checkin[], timeZone: string, from: number, to: number,
): Reminder[] {
  const active = vows.filter((v) => v.active && v.deletedAt === null)
  const answered = new Set(
    checkins.filter((c) => c.deletedAt === null && c.state !== 'blank').map((c) => c.id),
  )
  const times = [...new Set(active.flatMap((v) => v.times))]
  const out: Reminder[] = []
  const last = addDays(localIn(timeZone, to).date, 1)
  for (let date = addDays(localIn(timeZone, from).date, -1); date <= last; date = addDays(date, 1))
    for (const time of times) {
      const at = momentOf(timeZone, date, time)
      if (at <= from || at > to) continue
      const due = active.filter(
        (v) => v.times.includes(time) && !answered.has(`${v.id}|${date}|${time}`),
      )
      if (due.length) out.push({ at, date, time, vows: due })
    }
  return out.sort((a, b) => a.at - b.at)
}

export const reminderText = (r: Reminder) => ({
  title: `${formatTime(r.time)} check-in`,
  body: r.vows.map((v) => v.name).join(', '),
})
