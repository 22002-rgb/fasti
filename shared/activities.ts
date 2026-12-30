import { endOf } from './layout'
import { isHtml, notesHtml } from './notes'
import type { Activity, Block, Campaign, Kind, Tab } from './records'
import { addDays, dayLabel } from './time'

export const KINDS: { value: Kind; label: string; about: string }[] = [
  { value: 'task', label: 'To-do', about: 'Done once' },
  { value: 'routine', label: 'Routine', about: 'Stays for next time' },
  { value: 'project', label: 'Project', about: 'Takes several sessions' },
]

/** What a list from before types holds: by its name if that is plain, or by most of what is on it. */
export function guessKind(tab: Tab, activities: Activity[]): Kind {
  if (/to.?do|task|must/i.test(tab.name)) return 'task'
  if (/routine|habit|activit/i.test(tab.name)) return 'routine'
  if (/project|long.?term/i.test(tab.name)) return 'project'
  const mine = activities.filter((a) => a.tabId === tab.id && a.deletedAt === null)
  return mine.filter((a) => a.kind === 'routine').length * 2 > mine.length ? 'routine' : 'task'
}

/** The day a star is for: a routine from today on, anything else on the day it is due. */
export const starFor = (kind: Kind, due: string | null, today: string) => (kind === 'routine' || !due || due < today ? today : due)
export const starSays = (kind: Kind, due: string | null, today: string) =>
  kind === 'routine' ? 'every day' : dayLabel(starFor(kind, due, today), today).replace(/^To/, 'to')

/** A routine is never due. */
export const dueOf = (a: Activity) => (a.kind === 'routine' ? null : a.dueDate)
export const byDue = (a: Activity, b: Activity) =>
  (dueOf(a) ?? '9').localeCompare(dueOf(b) ?? '9') || a.title.localeCompare(b.title)

export interface TodoGroups {
  /** Due by today, most overdue first. */
  due: Activity[]
  /** The rest, list by list. */
  lists: { tab: Tab; rows: Activity[] }[]
  /** To-dos that already have a time. Routines and projects stay on their list, ready for another. */
  planned: { activity: Activity; block: Block }[]
}

/** The list beside a day, given that day's blocks and any others from today on. Things due more than a week away wait in Tasks. */
export function todoGroups(
  activities: Activity[], tabs: Tab[], blocks: Block[], date: string, now: number,
  /** Already shown above, under Must do. */
  above: ReadonlySet<string> = new Set(),
): TodoGroups {
  const ahead = new Map<string, Block>()
  for (const b of blocks) if (b.activityId && (b.done || b.date !== date || endOf(b) > now)) ahead.set(b.activityId, b)
  const live = activities.filter((a) => a.doneAt === null && !above.has(a.id))
  const isPlanned = (a: Activity) => a.kind === 'task' && ahead.has(a.id)
  const free = live.filter((a) => !isPlanned(a)).sort(byDue)
  const isDue = (a: Activity) => dueOf(a) !== null && dueOf(a)! <= date
  const soon = addDays(date, 7)
  return {
    due: free.filter(isDue),
    lists: tabs
      .map((tab) => ({ tab, rows: free.filter((a) => a.tabId === tab.id && !isDue(a) && (dueOf(a) ?? '') <= soon) }))
      .filter((l) => l.rows.length),
    planned: live.filter(isPlanned)
      .map((activity) => ({ activity, block: ahead.get(activity.id)! }))
      .sort((a, b) => a.block.date.localeCompare(b.block.date) || a.block.startMin - b.block.startMin),
  }
}

const web = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`)
/** The notes as one page, with whatever older versions kept in separate boxes. */
export const padOf = (a: Activity) =>
  [
    a.notes, ...(a.links ?? []).map((l) => (l.label === l.url ? web(l.url) : `${l.label}: ${web(l.url)}`)),
    a.message, a.leftOff && `Left off: ${a.leftOff}`,
  ].filter(Boolean).map((x, _, all) => (all.length > 1 && isHtml(a.notes) ? notesHtml(x as string) : x)).join(isHtml(a.notes) ? '' : '\n')
/** Saving the page empties those boxes, as it now holds them. */
export const savePad = (notes: string): Partial<Activity> => ({ notes, links: [], message: '', leftOff: '' })

/** A goal's description, with any milestones from before it was one page. */
export const goalText = (c: Campaign) =>
  [c.victory, ...(c.milestones ?? []).map((m) => `${m.done ? '✓' : '·'} ${m.text}`)].filter(Boolean).join('\n')

/** What a task has taken so far. */
export function sessionsOf(a: Activity, blocks: Block[]) {
  const mine = blocks.filter((b) => b.activityId === a.id && b.done && b.deletedAt === null)
  return { count: mine.length, minutes: mine.reduce((n, b) => n + b.lengthMin, 0) }
}
