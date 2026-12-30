import type { Tab } from './records'
import { addDays, DAY_END, DAY_START, mondayOf, SNAP, weekday } from './time'

export type Part = 'date' | 'time' | 'length' | 'list'
export interface Parsed {
  title: string
  date: string | null
  startMin: number | null
  lengthMin: number | null
  tabId: string | null
}
interface Context {
  today: string
  tabs: Tab[]
  /** Parts someone has switched off, whose words belong to the title after all. */
  ignore?: ReadonlySet<Part>
}

const DAY = 'mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?'
const MONTH =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'
const CLOCK = '(\\d{1,2})(?:[:.]([0-5]\\d))?\\s*([ap]m)?'
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const dayIndex = (word: string) => DAYS.indexOf(word.slice(0, 3).toLowerCase())
/** Stands where understood words were, so later rules can see what sat beside them. */
const TAKEN = '\u0000'

const whole = (source: string) => new RegExp(`(?<![\\w.:/#-])(?:${source})(?![\\w:/'’%-]|\\.\\d)`, 'i')

/** Minutes of the Fasti day, where 1am is late the same night. */
function minuteOf(hour: number, minute: number, half: string | undefined): number | null {
  if (hour > (half ? 12 : 24) || (half && hour === 0)) return null
  let h = hour
  if (half) h = (hour % 12) + (half.toLowerCase() === 'pm' ? 12 : 0)
  const total = Math.round((h * 60 + minute) / SNAP) * SNAP
  return total < DAY_START ? total + 1440 : Math.min(total, DAY_END - SNAP)
}
/** With no am or pm, 1 to 6 means the afternoon, unless written like 06:30. */
const guess = (digits: string) => {
  const h = Number(digits)
  return h >= 1 && h <= 6 && digits.length === 1 ? 'pm' : undefined
}

function realDate(y: number, m: number, d: number): string | null {
  const at = new Date(Date.UTC(y, m - 1, d))
  return at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? at.toISOString().slice(0, 10) : null
}

/** The first date on or after `from` that falls on one of the weekdays. */
export function firstOn(days: number[], from: string): string {
  for (let i = 0; i < 7; i++) if (days.includes(weekday(addDays(from, i)))) return addDays(from, i)
  return from
}

/**
 * Reads a line such as "lecture tue 10am 2h". Only clear phrases count, and
 * everything else stays in the title. Nothing leaves the device.
 */
export function parse(text: string, { today, tabs, ignore }: Context): Parsed {
  const out: Parsed = { title: '', date: null, startMin: null, lengthMin: null, tabId: null }
  let rest = text
  /** Tries one phrase, and removes its words if it means something. */
  const take = (part: Part, source: string, read: (m: RegExpExecArray) => boolean) => {
    if (ignore?.has(part)) return false
    const m = whole(source).exec(rest)
    if (!m || !read(m)) return false
    rest = `${rest.slice(0, m.index)}${TAKEN}${rest.slice(m.index + m[0].length)}`
    return true
  }
  const first = (...tries: (() => boolean)[]) => void tries.some((t) => t())

  // Lists: #culture, or the start of a name.
  if (!ignore?.has('list')) {
    const m = /(?<!\S)#([\p{L}\d-]+)/u.exec(rest)
    const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]/gu, '')
    const tab = m && tabs.find((t) => plain(t.name).startsWith(plain(m[1])))
    if (m && tab) {
      out.tabId = tab.id
      rest = `${rest.slice(0, m.index)}${TAKEN}${rest.slice(m.index + m[0].length)}`
    }
  }

  const setLength = (minutes: number) => {
    if (!(minutes > 0) || minutes > DAY_END - DAY_START) return false
    out.lengthMin = Math.max(SNAP, Math.round(minutes / SNAP) * SNAP)
    return true
  }
  // "6-7pm" gives a start and a length together.
  const ranged = take('time', `(?:from\\s+)?${CLOCK}\\s*(?:-|–|to|until|till)\\s*${CLOCK}`, (m) => {
    const [, h1, m1, half1, h2, m2, half2] = m
    if (!half1 && !half2 && !(m1 && m2) && !(m1 && m[0].includes('-'))) return false
    const end = minuteOf(Number(h2), Number(m2 ?? 0), half2 ?? (half1 ? undefined : guess(h2)))
    const start = minuteOf(Number(h1), Number(m1 ?? 0), half1 ?? half2 ?? guess(h1))
    if (start === null || end === null) return false
    let from = start
    let to = end
    if (!half1 && half2 && from >= to) from -= 720
    if (!half2) while (to <= from) to += 720
    if (from < DAY_START || to <= from || to > DAY_END) return false
    out.startMin = from
    return setLength(to - from)
  })

  if (!ranged || !out.lengthMin)
    first(
      () => take('length', '(?:for\\s+)?half\\s+an\\s+hour', () => setLength(30)),
      () => take('length', '(?:for\\s+)?an\\s+hour(?:\\s+and\\s+a\\s+half)?', (m) => setLength(/half/i.test(m[0]) ? 90 : 60)),
      () => take('length', '(?:for\\s+)?(\\d+)\\s*h(?:rs?|ours?)?\\s*(\\d{1,2})\\s*m(?:ins?|inutes?)?', (m) =>
        setLength(Number(m[1]) * 60 + Number(m[2]))),
      () => take('length', '(?:for\\s+)?(\\d+)h(\\d{2})', (m) => setLength(Number(m[1]) * 60 + Number(m[2]))),
      () => take('length', '(?:for\\s+)?(\\d+(?:\\.\\d+)?)\\s*(?:h|hrs?|hours?)', (m) => setLength(Number(m[1]) * 60)),
      () => take('length', '(?:for\\s+)?(\\d+)\\s*(?:m|mins?|minutes?)', (m) => setLength(Number(m[1]))),
    )

  const setStart = (minute: number | null) => {
    if (minute === null) return false
    out.startMin = minute
    return true
  }
  if (!ranged)
    first(
      () => take('time', '(?:at\\s+)?(\\d{1,2})(?:[:.]([0-5]\\d))?\\s*([ap]m)', (m) =>
        setStart(minuteOf(Number(m[1]), Number(m[2] ?? 0), m[3]))),
      () => take('time', '(?:at\\s+)?(\\d{1,2}):([0-5]\\d)', (m) =>
        setStart(minuteOf(Number(m[1]), Number(m[2]), guess(m[1])))),
      () => take('time', '(?:at\\s+)?(noon|midday|midnight)', (m) => setStart(/midnight/i.test(m[1]) ? 1440 : 720)),
      // "at 6" counts only where a time would end, so "look at 3 flats" stays a title.
      () => take('time', `at\\s+(\\d{1,2})(?=\\s*(?:$|${TAKEN}|(?:for|on|today|tonight|tomorrow|next|${DAY})\\b))`, (m) =>
        setStart(minuteOf(Number(m[1]), 0, guess(m[1])))),
    )

  const setDate = (date: string | null) => {
    if (!date) return false
    out.date = date
    return true
  }
  const dayMonth = (d: string, m: number, y?: string) => {
    if (y) return setDate(realDate(Number(y.length === 2 ? `20${y}` : y), m, Number(d)))
    const year = Number(today.slice(0, 4))
    const date = realDate(year, m, Number(d))
    return setDate(date && date < today ? realDate(year + 1, m, Number(d)) : date)
  }
  const month = (word: string) => MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1
  const by = '(?:(?:on|by|due|for)\\s+)?'
  first(
    () => take('date', `${by}(\\d{4})-(\\d{2})-(\\d{2})`, (m) => setDate(realDate(+m[1], +m[2], +m[3]))),
    () => take('date', `${by}(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH})(?:\\s+(20\\d{2}))?`, (m) => dayMonth(m[1], month(m[2]), m[3])),
    () => take('date', `${by}(${MONTH})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d{2}))?`, (m) => dayMonth(m[2], month(m[1]), m[3])),
    () => take('date', `${by}(\\d{1,2})/(\\d{1,2})(?:/(\\d{2}|\\d{4}))?`, (m) =>
      !/^(1\/[234]|3\/4|24\/7)$/.test(m[0]) && Number(m[2]) <= 12 && dayMonth(m[1], Number(m[2]), m[3])),
    () => take('date', `${by}(?:today|tonight)`, () => setDate(today)),
    () => take('date', `${by}(?:tomorrow|tmrw|tmr)`, () => setDate(addDays(today, 1))),
    () => take('date', 'yesterday', () => setDate(addDays(today, -1))),
    () => take('date', 'in\\s+(\\d{1,2})\\s+(day|week)s?', (m) =>
      setDate(addDays(today, Number(m[1]) * (/week/i.test(m[2]) ? 7 : 1)))),
    () => take('date', `${by}next\\s+week`, () => setDate(addDays(mondayOf(today), 7))),
    () => take('date', `${by}(?:this|the)\\s+weekend`, () => setDate(firstOn([5], today))),
    () => take('date', `(on\\s+|by\\s+|due\\s+|this\\s+|next\\s+)?(${DAY})`, (m) => {
      const word = m[2].toLowerCase()
      const before = rest.slice(0, m.index).trimEnd()
      const after = rest.slice(m.index + m[0].length).trimStart()
      // "sun" and "sat" are also ordinary words, so they need a sign that a day is meant.
      const sure = m[1] || !['sun', 'sat', 'wed'].includes(word) ||
        after === '' || after.startsWith(TAKEN) || before.endsWith(TAKEN)
      if (!sure) return false
      const n = dayIndex(word)
      return setDate(/next/i.test(m[1] ?? '') ? addDays(mondayOf(today), 7 + n) : firstOn([n], addDays(today, 1)))
    }),
  )

  out.title = rest.replaceAll(TAKEN, ' ').replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '')
  return out
}

/** The day something lands on when only its time was given. */
export function dayFor(p: Pick<Parsed, 'date' | 'startMin'>, today: string, minute: number): string | null {
  if (p.startMin === null) return p.date
  return p.date ?? (p.startMin < minute ? addDays(today, 1) : today)
}

/** What someone typed into a time box, such as 6pm, 18:30, 1830 or 9. */
export function readTime(text: string): number | undefined {
  const t = text.trim().toLowerCase().replace(/^at\s+/, '').replace(/\s+/g, '')
  if (/^(noon|midday)$/.test(t)) return 720
  if (t === 'midnight') return 1440
  const m = /^(\d{1,2})[:.]?([0-5]\d)?([ap])?m?$/.exec(t)
  if (!m) return undefined
  return minuteOf(Number(m[1]), Number(m[2] ?? 0), m[3] ? `${m[3]}m` : guess(m[1])) ?? undefined
}

/** A typed length: 1h 30m, 1:30, 1.5h, 90, or 2, where a small bare number means hours. */
export function readLength(text: string, most = DAY_END - DAY_START, step = SNAP): number | undefined {
  const t = text.trim().toLowerCase().replace(/\s+/g, '')
  const m = /^(?:(\d+(?:[.,]\d+)?)h(?:rs?|ours?)?)?(?:(\d+)(?:m(?:ins?|inutes?)?)?)?$/.exec(t)
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(t)
  let minutes: number
  if (clock) minutes = Number(clock[1]) * 60 + Number(clock[2])
  else if (!m || !t) return undefined
  else if (m[1]) minutes = Number(m[1].replace(',', '.')) * 60 + Number(m[2] ?? 0)
  else minutes = /m/.test(t) || Number(m[2]) >= 10 ? Number(m[2]) : Number(m[2]) * 60
  return minutes > 0 && minutes <= most ? Math.max(step, Math.round(minutes / step) * step) : undefined
}

/** A typed day: fri, tomorrow, 12 march. `near` lets a day without a year be one just gone. */
export function readDay(text: string, today: string, near = false): string | undefined {
  // "Fri 5 Mar", as days are shown, is known by its date alone.
  const { date, title } = parse(text.trim().replace(new RegExp(`^(?:${DAY}),?\\s+(?=\\d)`, 'i'), ''), { today, tabs: [] })
  if (!date || title) return undefined
  const lastYear = `${Number(date.slice(0, 4)) - 1}${date.slice(4)}`
  return near && !/\d{4}/.test(text) && date > addDays(today, 183) ? lastYear : date
}

/** A typed reminder: 10, 10m, 1h, 1 day, or 0 for the start. Words such as "none" give -1, for never. */
export function readRemind(text: string): number | undefined {
  const t = text.trim().toLowerCase().replace(/\s*(before|early)$/, '').replace(/\s+/g, '')
  if (/^(none|no|never|off)$/.test(t)) return -1
  if (/^(at(the)?)?start$|^now$/.test(t)) return 0
  if (/^(1|a|one)?days?$|^1d$/.test(t)) return 1440
  const m = /^(?:(\d+(?:\.\d+)?)h(?:rs?|ours?)?)?(?:(\d+)(?:m(?:ins?|inutes?)?)?)?$/.exec(t)
  if (!m || !t) return undefined
  const minutes = Math.round(Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0))
  return minutes <= 1440 ? minutes : undefined
}

/** Typed days, all at once: "next 13 days", "sat sun", "weekdays", "12 to 20 march", or "3 may, 5 may". */
export function readDays(text: string, today: string): string[] | undefined {
  const t = text.trim().toLowerCase().replace(/\s+/g, ' ')
  const run = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i))
  const span = /^(?:the )?(?:next )?(\d{1,3}) days?(?: from (.+))?$/.exec(t)
  if (span) {
    const from = span[2] ? readDay(span[2], today) : today
    const n = Number(span[1])
    return from && n > 0 && n <= 366 ? run(from, n) : undefined
  }
  if (/^weekdays?$/.test(t)) return [0, 1, 2, 3, 4].map((d) => firstOn([d], today)).sort()
  if (/^(the )?weekends?$/.test(t)) return [5, 6].map((d) => firstOn([d], today)).sort()
  if (/^(this|the) week$/.test(t)) return run(mondayOf(today), 7)
  if (/^next week$/.test(t)) return run(addDays(mondayOf(today), 7), 7)
  const words = t.replace(/^every /, '').split(/\s*(?:,|&|\band\b|\s)\s*/).filter(Boolean)
  if (words.length && words.every((w) => new RegExp(`^(?:${DAY})s?$`).test(w)))
    return [...new Set(words.map((w) => firstOn([dayIndex(w)], today)))].sort()
  const ends = /^(.+?)\s*(?:\bto\b|\buntil\b|\btill\b|–|-)\s*(.+)$/.exec(t)
  if (ends) {
    const to = readDay(ends[2], today)
    // "12 to 20 march" names the month once.
    const from = readDay(ends[1], today) ?? (to && /^\d{1,2}$/.test(ends[1]) ? realDate(+to.slice(0, 4), +to.slice(5, 7), +ends[1]) : null)
    if (!from || !to || from > to || addDays(from, 366) < to) return undefined
    const out = []
    for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
    return out
  }
  const each = t.split(/\s*(?:,|&|\band\b)\s*/).map((d) => readDay(d, today))
  return each.length && each.every((d) => d !== undefined) ? [...new Set(each as string[])].sort() : undefined
}

/** A typed rhythm: "every 3 weeks", "fortnightly", "monthly", "10 days". Null is just once. */
export function readEvery(text: string): { unit: 'day' | 'week' | 'month'; every: number } | null | undefined {
  const t = text.trim().toLowerCase().replace(/^every\s+|^each\s+/, '')
  if (/^(once|never|no|none|just these( days)?|)$/.test(t)) return null
  if (/^(fortnight(ly)?|other week)$/.test(t)) return { unit: 'week', every: 2 }
  const plain = /^(daily|weekly|monthly|yearly|year)$/.exec(t)?.[1]
  if (plain) return plain.startsWith('year') ? { unit: 'month', every: 12 } : { unit: plain === 'daily' ? 'day' : plain === 'weekly' ? 'week' : 'month', every: 1 }
  const m = /^(?:(\d{1,2}|other|second|2nd|third|3rd)\s*)?(day|week|month)s?$/.exec(t)
  if (!m) return undefined
  const every = !m[1] ? 1 : /^\d+$/.test(m[1]) ? Number(m[1]) : /^(third|3rd)$/.test(m[1]) ? 3 : 2
  return every > 0 ? { unit: m[2] as 'day' | 'week' | 'month', every } : undefined
}
