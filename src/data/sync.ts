import { type SyncRecord, type SyncResponse, TABLES, type TableName } from '../../shared/records'
import { api, ApiError } from './api'
import { alignKinds, alignPatterns, alignSteps, alignVows, db } from './db'
import { settleDay } from './store'

const BATCH = 200
const EVERY_MS = 20_000

export type SyncState = 'off' | 'syncing' | 'synced' | 'waiting' | 'signed-out'
let state: SyncState = 'off'
const listeners = new Set<() => void>()
export const syncState = () => state
export function onSyncState(fn: () => void) {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}
function set(next: SyncState) {
  if (next === state) return
  state = next
  for (const fn of listeners) fn()
}

const setting = async <T>(key: string) => (await db.settings.get(key))?.value as T | undefined
export const isSignedIn = async () => (await setting<boolean>('signedIn')) === true

async function unsent(): Promise<SyncRecord[]> {
  const out: SyncRecord[] = []
  for (const table of TABLES) {
    if (out.length >= BATCH) break
    const rows = await db[table].where('dirty').equals(1).limit(BATCH - out.length).toArray()
    for (const { dirty: _, ...data } of rows) out.push({ table, data })
  }
  return out
}

async function receive(res: SyncResponse, sent: SyncRecord[]) {
  await db.transaction('rw', [...TABLES.map((t) => db[t]), db.settings], async () => {
    for (const { table, data } of sent) {
      const now = await db[table].get(data.id)
      // Changed again while the request was out: leave it marked to send.
      if (now && now.updatedAt === data.updatedAt) await db.table(table).put({ ...data, dirty: 0 })
    }
    const days = new Set<string>()
    for (const { table, data } of res.changes) {
      if (!TABLES.includes(table as TableName)) continue
      const mine = await db[table].get(data.id)
      if (mine?.dirty && mine.updatedAt > data.updatedAt) continue
      await db.table(table).put({ ...data, dirty: 0 })
      if (table === 'blocks') days.add((data as unknown as { date: string }).date)
    }
    for (const d of days) await settleDay(d)
    if (res.changes.some((c) => c.table === 'tabs' || c.table === 'activities')) {
      await alignKinds()
      await alignSteps()
    }
    if (res.changes.some((c) => c.table === 'vows')) await alignVows()
    if (res.changes.some((c) => c.table === 'cycles')) await alignPatterns()
    await db.settings.put({ key: 'rev', value: res.rev })
  })
}

let running: Promise<void> | null = null
let again = false

async function loop() {
  set('syncing')
  try {
    let more = true
    while (more) {
      const changes = await unsent()
      const res = await api<SyncResponse>('sync', {
        since: (await setting<number>('rev')) ?? 0,
        changes,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
      await receive(res, changes)
      more = res.more || changes.length === BATCH
    }
    set('synced')
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      await db.settings.put({ key: 'signedIn', value: false })
      set('signed-out')
    } else set('waiting')
  }
}

/** Sends and fetches changes. Calls made while one is running are folded into one more. */
export async function sync(): Promise<void> {
  if (!(await isSignedIn())) return
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      await loop()
    } while (again && state === 'synced')
  })().finally(() => (running = null))
  return running
}

let timer = 0
export function syncSoon() {
  clearTimeout(timer)
  timer = window.setTimeout(() => void sync(), 800)
}

/** Keeps this device up to date while it is open, and catches up when it comes back. */
export function startSync() {
  const wake = () => {
    if (!document.hidden) void sync()
  }
  const tick = setInterval(wake, EVERY_MS)
  window.addEventListener('online', wake)
  document.addEventListener('visibilitychange', wake)
  wake()
  return () => {
    clearInterval(tick)
    window.removeEventListener('online', wake)
    document.removeEventListener('visibilitychange', wake)
  }
}

export async function signedIn() {
  // Start from the beginning, and offer everything on this device to the server.
  await db.transaction('rw', [...TABLES.map((t) => db[t]), db.settings], async () => {
    for (const t of TABLES) await db.table(t).toCollection().modify({ dirty: 1 })
    await db.settings.bulkPut([{ key: 'rev', value: 0 }, { key: 'signedIn', value: true }])
  })
  await sync()
}

export const unsentCount = async () => (await unsent()).length

/** Signs out and clears this device. The synced copy stays on the server. */
export async function signOut() {
  await api('auth/logout', {})
  await db.delete()
  location.reload()
}
