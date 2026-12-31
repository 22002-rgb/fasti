/** Every record that syncs. Deleted records stay as markers so other devices learn of it. */
export interface Base {
  id: string
  updatedAt: number
  deletedAt: number | null
}

export interface Block extends Base {
  /** The Fasti day, 5am to 5am, as YYYY-MM-DD. */
  date: string
  startMin: number
  lengthMin: number
  label: string
  /** The task it is for. */
  activityId: string | null
  done: boolean
  /** Minutes before it starts to send a reminder. Null follows the usual setting, and -1 means never. */
  remind?: number | null
  /** What is inside it, when it is a group. Read it through `withParts`, which fits it to the length. */
  parts?: Part[]
  /** Undone before it counted, so a repeated block shows its usual plan again. */
  void?: boolean
}

/** One task inside a block, and its share of the time. */
export interface Part { id: string; label: string; min: number; done: boolean }

export interface Link { id: string; label: string; url: string }
export interface Check { id: string; text: string; done: boolean }

/**
 * How a task behaves. A 'task' is done once, a 'routine' stays for next time, and a 'project'
 * takes as many sessions as it needs. Another kind is one more word here and one more line in KINDS.
 */
export type Kind = 'task' | 'routine' | 'project'

export interface Activity extends Base {
  title: string
  tabId: string
  /** Always that of its list. */
  kind: Kind
  /** No longer used: everything starts at 15 minutes and is stretched on the day. */
  defaultLength: number
  /** Kept but ignored for a routine. */
  dueDate: string | null
  campaignId: string | null
  notes: string
  /** The tasks inside this one, by id and in order. */
  parts?: string[]
  /** From before tasks could hold others. `alignSteps` makes a task of each. */
  checklist?: Check[]
  /** From before notes were one page. `padOf` folds these into the notes. */
  links: Link[]
  message: string
  leftOff: string
  /** Where it came from, so smart notes can create items later. */
  source: string
  doneAt: number | null
  /** The day it must be done, or for a routine the day from which it is starred. */
  star?: string | null
  /** How many days a week a starred routine is for. Every day unless it says. */
  starTimes?: number | null
}

export interface Tab extends Base {
  name: string
  order: number
  /** What every task on it is. `alignKinds` fills it in on lists from before types. */
  kind?: Kind
}

/** Something kept every day, such as no games. One tick a day. */
export interface Vow extends Base {
  name: string
  /** From when it was asked about several times a day. */
  times: number[]
  /** Days already kept in a row before `since`. */
  startCount: number
  active: boolean
  /** The day its daily ticks begin. `alignVows` fills it in on ones from before. */
  since?: string
}

export interface Checkin extends Base {
  /** What was kept: a vow, or a starred task. */
  vowId: string
  date: string
  time: number
  state: 'held' | 'slipped' | 'blank'
}

export interface PlanItem {
  id: string
  startMin: number
  lengthMin: number
  label: string
  activityId: string | null
  remind?: number | null
  parts?: Part[]
}
export interface CycleItem extends PlanItem {
  week: number
  weekday: number
  /** Set when a change applies from a date onwards. */
  from: string | null
  until: string | null
}
/** A type of day, such as a uni day, laid out once. */
export interface Template extends Base {
  name: string
  items: PlanItem[]
  /** Which of a few quiet colours marks it on the calendar. */
  hue?: number
}
/** Repeating blocks from before day types. They run until stopped, and no new ones are made. */
export interface Cycle extends Base {
  name: string
  weeks: number
  startDate: string
  endDate: string
  items: CycleItem[]
  /** Day types by "week-weekday". `alignPatterns` moves them to rules of their own. */
  templates: Record<string, string>
}

export interface Milestone { id: string; text: string; done: boolean }
export interface Campaign extends Base {
  title: string
  /** Its description. */
  victory: string
  startDate: string
  deadline: string
  /** From before a goal was one description, which now shows them. */
  milestones: Milestone[]
  /** Weekly target in minutes. */
  weeklyTarget: number
  status: 'active' | 'won' | 'retired'
  closedOn: string | null
}

export type EventKind = 'semester' | 'deadline' | 'other'
export interface CalendarEvent extends Base {
  title: string
  startDate: string
  endDate: string
  kind: EventKind
}

/** Holidays are no longer a part of Fasti. Any saved before then stay out of sight. */
export const isShown = (e: CalendarEvent) => e.deletedAt === null && (e.kind as string) !== 'holiday'

export interface Pref extends Base {
  value: unknown
}

export interface Tables {
  blocks: Block
  activities: Activity
  tabs: Tab
  vows: Vow
  checkins: Checkin
  templates: Template
  cycles: Cycle
  campaigns: Campaign
  events: CalendarEvent
  prefs: Pref
}
export type TableName = keyof Tables
export const TABLES: TableName[] = [
  'blocks', 'activities', 'tabs', 'vows', 'checkins',
  'templates', 'cycles', 'campaigns', 'events', 'prefs',
]

export interface SyncRecord {
  table: TableName
  data: Base
}
export interface SyncRequest {
  since: number
  changes: SyncRecord[]
  timeZone: string
}
export interface SyncResponse {
  rev: number
  more: boolean
  changes: SyncRecord[]
}
