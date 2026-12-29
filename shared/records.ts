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
  /** Minutes before it starts to send a reminder. None unless chosen. */
  remind?: number | null
  /** Undone before it counted, so a repeated block shows its usual plan again. */
  void?: boolean
}

export interface Link { id: string; label: string; url: string }
export interface Check { id: string; text: string; done: boolean }

export interface Activity extends Base {
  title: string
  tabId: string
  kind: 'routine' | 'task'
  defaultLength: number
  dueDate: string | null
  campaignId: string | null
  notes: string
  links: Link[]
  checklist: Check[]
  /** The line from your past self. */
  message: string
  leftOff: string
  /** Where it came from, so smart notes can create items later. */
  source: string
  doneAt: number | null
}

export interface Tab extends Base {
  name: string
  order: number
  /** Items in a must tab feed the Must today list. */
  must: boolean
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
  victory: string
  startDate: string
  deadline: string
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
