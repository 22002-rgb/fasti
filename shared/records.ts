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
  activityId: string | null
  ink: boolean
  done: boolean
  /** Minutes before it starts to send a reminder. Null follows the usual setting, and -1 means never. */
  remind?: number | null
  /** Undone before it counted, so a repeated block shows its usual plan again. */
  void?: boolean
}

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
  checklist: Check[]
  /** From before notes were one page. `padOf` folds these into the notes. */
  links: Link[]
  message: string
  leftOff: string
  /** Where it came from, so smart notes can create items later. */
  source: string
  doneAt: number | null
}

export interface Tab extends Base {
  name: string
  order: number
  /** What every task on it is. `alignKinds` fills it in on lists from before types. */
  kind?: Kind
}

export interface Vow extends Base {
  name: string
  times: number[]
  /** Days already held before Fasti, for example in Res Gestae. */
  startCount: number
  active: boolean
}

export interface Checkin extends Base {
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
  ink: boolean
  activityId: string | null
  remind?: number | null
}
export interface CycleItem extends PlanItem {
  week: number
  weekday: number
  /** Set when a change applies from a date onwards. */
  from: string | null
  until: string | null
}
export interface Template extends Base {
  name: string
  items: PlanItem[]
}
export interface Cycle extends Base {
  name: string
  weeks: number
  startDate: string
  endDate: string
  items: CycleItem[]
  /** Day templates by "week-weekday", such as "0-2". */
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

export type EventKind = 'holiday' | 'semester' | 'deadline' | 'other'
export interface CalendarEvent extends Base {
  title: string
  startDate: string
  endDate: string
  kind: EventKind
}

export interface Pref extends Base {
  value: unknown
}
/** What is written about a day, kept as the pref "day|2027-03-02". */
export interface DayNote {
  /** The kind of day wanted, written the evening before. */
  aim: string
  /** What was accomplished, written that evening. */
  won: string
  closed: boolean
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
