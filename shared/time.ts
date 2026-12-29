/** Minutes are counted from midnight of the Fasti day, which runs 5am to 5am. */
export const DAY_START = 5 * 60
export const DAY_END = 29 * 60
export const SNAP = 15

const pad = (n: number) => String(n).padStart(2, '0')

/** The Fasti day and minute for a moment, read from the device's own clock. */
export function fastiNow(now: Date): { date: string; minute: number } {
  const civil = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  const minute = now.getHours() * 60 + now.getMinutes()
  return minute < DAY_START
    ? { date: addDays(civil, -1), minute: minute + 1440 }
    : { date: civil, minute }
}

// Dates are plain calendar dates, so arithmetic is done in UTC to avoid clock changes.
const toUtc = (date: string) => new Date(`${date}T00:00:00Z`)

export function addDays(date: string, days: number): string {
  const d = toUtc(date)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function formatDate(date: string): string {
  const part = (o: Intl.DateTimeFormatOptions) =>
    toUtc(date).toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' })
  return `${part({ weekday: 'long' })} ${part({ day: 'numeric' })} ${part({ month: 'long' })}`
}

export function formatTime(minute: number): string {
  const h = Math.floor(minute / 60) % 24
  const m = minute % 60
  return `${h % 12 || 12}${m ? `:${pad(m)}` : ''}${h < 12 ? 'am' : 'pm'}`
}

export function formatLength(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ')
}

/** Monday is 0. */
export const weekday = (date: string) => (toUtc(date).getUTCDay() + 6) % 7
export const mondayOf = (date: string) => addDays(date, -weekday(date))
export const daysBetween = (from: string, to: string) =>
  Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000)
export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const shortDate = (date: string) =>
  toUtc(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** Today, Tomorrow, then "Fri 1 Jan", with the year only when it differs. */
export function dayLabel(date: string, today: string): string {
  const away = daysBetween(today, date)
  if (away === 0) return 'Today'
  if (away === 1) return 'Tomorrow'
  if (away === -1) return 'Yesterday'
  const year = away > 300 || away < -300 ? ` ${date.slice(0, 4)}` : ''
  return `${DAY_NAMES[weekday(date)]} ${shortDate(date)}${year}`
}
