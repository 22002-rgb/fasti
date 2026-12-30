import { DurableObject } from 'cloudflare:workers'
import {
  generateAuthenticationOptions, generateRegistrationOptions,
  verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server'
import {
  type Activity, type Block, type Checkin, type Pref, type SyncRecord, type SyncRequest, type SyncResponse, TABLES, type Vow,
} from '../shared/records'
import { booksOf, withBlocks } from '../shared/books'
import { type Daily, dayTick, keptDays } from '../shared/daily'
import { dayTypesOf } from '../shared/daytypes'
import { type Plan, resolveDay } from '../shared/ordo'
import { mondayOf } from '../shared/time'
import { blockNotices, DAILY_PREF, DAILY_TIME, dailyNotices, dayIn, type Notice, REMIND_PREF, remindDates } from '../shared/schedule'
import type { Env } from './index'
import { fromB64url, newVapidKeys, send, type Subscription, toB64url, type VapidKeys } from './push'

const DAY = 86_400_000
const PAGE = 500
const MAX_RECORD = 100_000
const LINK_MINUTES = 10
const LINK_TRIES = 8
/** A reminder this late is no longer useful. */
const STALE = 3_600_000

class Refusal extends Error {
  constructor(message: string, readonly status = 400) {
    super(message)
  }
}

const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  Response.json(data, { status, headers: { 'cache-control': 'no-store', ...headers } })

const hash = async (s: string) =>
  toB64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))

// No 0, 1, I or O, so codes survive being copied by hand.
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const code = (n: number) =>
  [...crypto.getRandomValues(new Uint8Array(n))].map((b) => LETTERS[b % 32]).join('')
const groups = (s: string) => s.match(/.{4}/g)!.join('-')
const plain = (s: unknown) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

type Row = Record<string, SqlStorageValue>

export class Store extends DurableObject<Env> {
  private sql: SqlStorage

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS records (
        tbl TEXT NOT NULL, id TEXT NOT NULL, updated_at INTEGER NOT NULL,
        rev INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (tbl, id)
      );
      CREATE INDEX IF NOT EXISTS records_rev ON records (rev);
      CREATE INDEX IF NOT EXISTS records_date ON records (tbl, json_extract(data, '$.date'));
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS credentials (
        id TEXT PRIMARY KEY, public_key TEXT NOT NULL, counter INTEGER NOT NULL, transports TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS challenges (challenge TEXT PRIMARY KEY, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS recovery (hash TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS devices (endpoint TEXT PRIMARY KEY, sub TEXT NOT NULL, session TEXT NOT NULL);
    `)
  }

  private rows<T extends Row>(query: string, ...args: SqlStorageValue[]) {
    return this.sql.exec<T>(query, ...args).toArray()
  }
  private meta<T>(key: string): T | undefined {
    const row = this.rows<{ value: string }>('SELECT value FROM meta WHERE key = ?', key)[0]
    return row && (JSON.parse(row.value) as T)
  }
  private setMeta(key: string, value: unknown) {
    if (JSON.stringify(this.meta(key)) === JSON.stringify(value)) return
    this.sql.exec('INSERT OR REPLACE INTO meta VALUES (?, ?)', key, JSON.stringify(value))
  }
  private get claimed() {
    return this.rows('SELECT id FROM credentials LIMIT 1').length > 0
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const path = url.pathname.slice('/api/'.length)
    try {
      if (request.method === 'POST' && request.headers.get('origin') !== url.origin)
        throw new Refusal('That request came from another site.', 403)
      const session = await this.session(request)
      const route = `${request.method} ${path}`
      if (route === 'GET auth/status')
        return json({ claimed: this.claimed, signedIn: session !== null })
      const body =
        request.method === 'POST' ? ((await request.json()) as Record<string, any>) : {}
      switch (route) {
        case 'POST auth/register/start': return json(await this.registerStart(url, body, session))
        case 'POST auth/register/finish': return await this.registerFinish(url, body, session)
        case 'POST auth/login/start': return json(await this.loginStart(url))
        case 'POST auth/login/finish': return await this.loginFinish(url, body)
      }
      if (session === null) throw new Refusal('Please sign in.', 401)
      switch (route) {
        case 'POST auth/logout':
          this.sql.exec('DELETE FROM sessions WHERE hash = ?', session)
          this.sql.exec('DELETE FROM devices WHERE session = ?', session)
          return json({}, 200, { 'set-cookie': this.cookie('', 0) })
        case 'POST auth/link': return json(await this.newLink())
        case 'POST auth/recovery': return json({ codes: await this.newRecovery() })
        case 'POST sync': return json(await this.sync(body as SyncRequest, url))
        case 'GET push/key': return json({ key: (await this.vapid()).publicKey })
        case 'POST push/subscribe': return json(this.subscribe(body, session))
        case 'POST push/unsubscribe':
          this.sql.exec('DELETE FROM devices WHERE endpoint = ?', String(body.endpoint))
          return json({})
        case 'POST push/test':
          return json({ sent: await this.notify({
            at: Date.now(), title: 'Fasti', body: 'This is how a reminder looks, sounds and feels.', tag: 'test',
          }) })
        case 'POST checkin':
          await this.allKept(body)
          return json({})
      }
      throw new Refusal('Not found.', 404)
    } catch (e) {
      if (e instanceof Refusal) return json({ error: e.message }, e.status)
      console.error(e)
      return json({ error: 'Something went wrong on the server.' }, 500)
    }
  }

  // Sign-in

  private cookie(value: string, seconds: number) {
    return `__Host-fasti=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict`
  }
  private async session(request: Request): Promise<string | null> {
    const token = /(?:^|;\s*)__Host-fasti=([\w-]+)/.exec(request.headers.get('cookie') ?? '')?.[1]
    if (!token) return null
    const h = await hash(token)
    const row = this.rows('SELECT 1 FROM sessions WHERE hash = ? AND expires > ?', h, Date.now())[0]
    return row ? h : null
  }
  private async openSession(extra: object = {}) {
    const token = toB64url(crypto.getRandomValues(new Uint8Array(32)))
    this.sql.exec('DELETE FROM sessions WHERE expires < ?', Date.now())
    this.sql.exec('INSERT INTO sessions VALUES (?, ?)', await hash(token), Date.now() + 390 * DAY)
    return json({ ok: true, ...extra }, 200, { 'set-cookie': this.cookie(token, 390 * 86_400) })
  }
  private remember(challenge: string) {
    this.sql.exec('DELETE FROM challenges WHERE expires < ?', Date.now())
    this.sql.exec('INSERT INTO challenges VALUES (?, ?)', challenge, Date.now() + 5 * 60_000)
  }
  /** Each challenge works once. */
  private spend = (challenge: string) =>
    this.rows('DELETE FROM challenges WHERE challenge = ? AND expires > ? RETURNING challenge',
      challenge, Date.now()).length === 1

  /** The first passkey claims the app. After that, a new one needs a session or a valid code. */
  private async mayRegister(input: unknown, session: string | null, spendIt: boolean) {
    if (!this.claimed || session) return
    const given = await hash(plain(input))
    const link = this.meta<{ hash: string; expires: number; tries: number }>('link')
    if (link && link.expires > Date.now() && link.tries < LINK_TRIES) {
      if (link.hash === given) {
        if (spendIt) this.sql.exec("DELETE FROM meta WHERE key = 'link'")
        return
      }
      this.setMeta('link', { ...link, tries: link.tries + 1 })
    }
    if (this.rows('SELECT 1 FROM recovery WHERE hash = ?', given).length) {
      if (spendIt) this.sql.exec('DELETE FROM recovery WHERE hash = ?', given)
      return
    }
    throw new Refusal('That code is wrong or has expired.', 403)
  }

  private async registerStart(url: URL, body: Record<string, any>, session: string | null) {
    await this.mayRegister(body.code, session, false)
    const options = await generateRegistrationOptions({
      rpName: 'Fasti',
      rpID: url.hostname,
      userName: 'Fasti',
      userID: new TextEncoder().encode('fasti-owner'),
      attestationType: 'none',
      excludeCredentials: this.rows<{ id: string }>('SELECT id FROM credentials'),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    })
    this.remember(options.challenge)
    return options
  }

  private async registerFinish(url: URL, body: Record<string, any>, session: string | null) {
    const result = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: this.spend,
      expectedOrigin: url.origin,
      expectedRPID: url.hostname,
      requireUserVerification: true,
    }).catch(() => ({ verified: false as const, registrationInfo: undefined }))
    if (!result.verified || !result.registrationInfo)
      throw new Refusal('That passkey could not be checked. Please try again.')
    const { credential } = result.registrationInfo
    // Checked again here, so two people cannot both claim a new app.
    await this.mayRegister(body.code, session, true)
    const first = !this.claimed
    this.sql.exec('INSERT INTO credentials VALUES (?, ?, ?, ?)',
      credential.id, toB64url(credential.publicKey), credential.counter,
      JSON.stringify(credential.transports ?? []))
    return this.openSession(first ? { codes: await this.newRecovery() } : {})
  }

  private async loginStart(url: URL) {
    const options = await generateAuthenticationOptions({
      rpID: url.hostname, userVerification: 'required',
    })
    this.remember(options.challenge)
    return options
  }

  private async loginFinish(url: URL, body: Record<string, any>) {
    const saved = this.rows<{ id: string; public_key: string; counter: number }>(
      'SELECT * FROM credentials WHERE id = ?', String(body.response?.id))[0]
    if (!saved) throw new Refusal('Fasti does not know that passkey.', 403)
    const result = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge: this.spend,
      expectedOrigin: url.origin,
      expectedRPID: url.hostname,
      requireUserVerification: true,
      credential: { id: saved.id, publicKey: fromB64url(saved.public_key), counter: saved.counter },
    }).catch(() => null)
    if (!result?.verified) throw new Refusal('That passkey could not be checked. Please try again.', 403)
    this.sql.exec('UPDATE credentials SET counter = ? WHERE id = ?',
      result.authenticationInfo.newCounter, saved.id)
    return this.openSession()
  }

  private async newLink() {
    const c = code(8)
    this.setMeta('link', { hash: await hash(c), expires: Date.now() + LINK_MINUTES * 60_000, tries: 0 })
    return { code: groups(c), minutes: LINK_MINUTES }
  }

  private async newRecovery() {
    const codes = Array.from({ length: 8 }, () => code(16))
    const hashes = await Promise.all(codes.map(hash))
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM recovery')
      for (const h of hashes) this.sql.exec('INSERT INTO recovery VALUES (?)', h)
    })
    return codes.map(groups)
  }

  // Sync: the latest change to each record wins, and every accepted change gets the next number.

  private async sync(req: SyncRequest, url: URL): Promise<SyncResponse> {
    if (!Array.isArray(req.changes) || req.changes.length > PAGE || !Number.isInteger(req.since))
      throw new Refusal('That sync request is not valid.')
    const refused: SyncRecord[] = []
    this.ctx.storage.transactionSync(() => {
      let rev = this.meta<number>('rev') ?? 0
      for (const { table, data } of req.changes) {
        const text = JSON.stringify(data)
        if (!TABLES.includes(table) || typeof data?.id !== 'string' ||
          !Number.isInteger(data.updatedAt) || text.length > MAX_RECORD)
          throw new Refusal('A record could not be saved.')
        const old = this.rows<{ updated_at: number; data: string }>(
          'SELECT updated_at, data FROM records WHERE tbl = ? AND id = ?', table, data.id)[0]
        if (old && old.updated_at >= data.updatedAt) {
          if (old.data !== text) refused.push({ table, data: JSON.parse(old.data) })
          continue
        }
        this.sql.exec('INSERT OR REPLACE INTO records VALUES (?, ?, ?, ?, ?)',
          table, data.id, data.updatedAt, ++rev, text)
      }
      this.setMeta('rev', rev)
    })
    this.setMeta('origin', url.origin)
    const moved = validZone(req.timeZone) && req.timeZone !== this.meta('timeZone')
    if (moved) this.setMeta('timeZone', req.timeZone)
    // Goals and the hours shown never change what is due.
    if (moved || req.changes.some((c) => c.table !== 'campaigns' && (c.table !== 'prefs' || /^(rule\||kind\||book\||remind$|daily$)/.test(c.data.id))))
      await this.schedule()

    const rows = this.rows<{ tbl: string; rev: number; data: string }>(
      'SELECT tbl, rev, data FROM records WHERE rev > ? ORDER BY rev LIMIT ?', req.since, PAGE)
    return {
      rev: rows.at(-1)?.rev ?? req.since,
      more: rows.length === PAGE,
      changes: [
        ...refused,
        ...rows.map((r) => ({ table: r.tbl, data: JSON.parse(r.data) }) as SyncRecord),
      ],
    }
  }

  // Notifications

  private async vapid(): Promise<VapidKeys> {
    const saved = this.meta<VapidKeys>('vapid')
    if (saved) return saved
    const made = await newVapidKeys()
    // Another request may have made them while this one waited.
    const now = this.meta<VapidKeys>('vapid')
    if (now) return now
    this.setMeta('vapid', made)
    return made
  }

  private subscribe(body: Record<string, any>, session: string) {
    const sub = body.subscription as Subscription | undefined
    const ok = sub && typeof sub.endpoint === 'string' && sub.keys?.p256dh && sub.keys?.auth &&
      (sub.endpoint.startsWith('https://') ||
        (this.env.TEST_PUSH && sub.endpoint.startsWith(this.env.TEST_PUSH)))
    if (!ok) throw new Refusal('This browser gave no usable notification address.')
    this.sql.exec('INSERT OR REPLACE INTO devices VALUES (?, ?, ?)',
      sub.endpoint, JSON.stringify(sub), session)
    return {}
  }

  private async notify(notice: Notice) {
    const keys = await this.vapid()
    const subject = this.meta<string>('origin') ?? 'https://example.com'
    const devices = this.rows<{ endpoint: string; sub: string }>('SELECT endpoint, sub FROM devices')
    await Promise.all(devices.map(async (d) => {
      try {
        const keep = await send(JSON.parse(d.sub), keys, subject, JSON.stringify(notice))
        if (!keep) this.sql.exec('DELETE FROM devices WHERE endpoint = ?', d.endpoint)
      } catch (e) {
        console.error('push failed', e)
      }
    }))
    return devices.length
  }

  private table<T>(name: string) {
    return this.rows<{ data: string }>('SELECT data FROM records WHERE tbl = ?', name)
      .map((r) => JSON.parse(r.data) as T)
  }
  /** Only the days asked for, so the cost does not grow with the years behind them. */
  private dated<T>(name: string, from: string, to: string) {
    return this.rows<{ data: string }>(
      "SELECT data FROM records WHERE tbl = ? AND json_extract(data, '$.date') BETWEEN ? AND ?", name, from, to)
      .map((r) => JSON.parse(r.data) as T)
  }
  private one<T>(name: string, id: string) {
    const row = this.rows<{ data: string }>('SELECT data FROM records WHERE tbl = ? AND id = ?', name, id)[0]
    return row && (JSON.parse(row.data) as T)
  }

  /** "All kept", pressed on a notification: everything kept daily is ticked for that day. */
  private async allKept({ date }: Record<string, any>) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Refusal('That check-in is not valid.')
    const at = Date.now()
    this.ctx.storage.transactionSync(() => {
      let rev = this.meta<number>('rev') ?? 0
      for (const v of this.table<Vow>('vows')) {
        if (!v.active || v.deletedAt !== null) continue
        const id = dayTick(v.id, date)
        const old = this.one<Checkin>('checkins', id)
        if (old && old.deletedAt === null && old.state !== 'blank') continue
        const made: Checkin = {
          id, vowId: v.id, date, time: 0, state: 'held', updatedAt: Math.max(at, (old?.updatedAt ?? 0) + 1), deletedAt: null,
        }
        this.sql.exec('INSERT OR REPLACE INTO records VALUES (?, ?, ?, ?, ?)', 'checkins', id, made.updatedAt, ++rev, JSON.stringify(made))
      }
      this.setMeta('rev', rev)
    })
    await this.schedule()
  }

  /** Everything to send after `from` and up to `to`: what is left of the day, and blocks that ask for it. */
  private reminders(from: number, to: number): Notice[] {
    const zone = this.meta<string>('timeZone') ?? 'UTC'
    const dates = remindDates(zone, from, to)
    const span = [dates[0], dates.at(-1)!] as const
    const saved = this.dated<Block>('blocks', ...span)
    const prefs = this.table<Pref>('prefs').filter((p) => p.deletedAt === null)
    const minutes = (id: string, otherwise: number | null) => {
      const p = prefs.find((x) => x.id === id)
      return p ? (typeof p.value === 'number' ? p.value : null) : otherwise
    }
    const plan: Plan = { cycles: this.table('cycles'), templates: this.table('templates'), types: dayTypesOf(prefs) }
    const blocks = dates.flatMap((d) => resolveDay(d, saved.filter((b) => b.date === d), plan).blocks)
    const activities = this.table<Activity>('activities').filter((a) => a.star)
    const books = booksOf(prefs).filter((b) => b.shelf === 'now')
    // A project starred some days ago may have been done since, and a book is read over many days.
    const since = [mondayOf(span[0]), ...activities.filter((a) => a.kind === 'project').map((a) => a.star!), ...books.map((b) => b.startedOn ?? span[0])].sort()[0]
    const past = this.dated<Block>('blocks', since, span[1])
    const daily: Daily = {
      vows: this.table<Vow>('vows'), activities, dayOf: (at: number) => dayIn(zone, at),
      kept: keptDays(this.dated('checkins', since, span[1]), past), books: withBlocks(books, past),
    }
    return [
      ...dailyNotices(daily, zone, from, to, minutes(DAILY_PREF, DAILY_TIME)),
      ...blockNotices(blocks, zone, from, to, minutes(REMIND_PREF, null)),
    ].sort((a, b) => a.at - b.at)
  }

  /** Wakes at the next reminder, in the time zone of the device that synced last. */
  private async schedule() {
    const now = Date.now()
    const current = await this.ctx.storage.getAlarm()
    // An alarm already due must still run, so it is never pushed back.
    if (current !== null && current <= now) return
    const next = this.nextWake(now, current ?? undefined)
    if (current !== next) await this.wakeAt(next)
  }
  /** With nothing soon it still wakes daily, so a block weeks ahead is not missed if no device opens. */
  private nextWake(now: number, otherwise = now + DAY) {
    return this.reminders(now, now + 2 * DAY)[0]?.at ?? otherwise
  }
  private async wakeAt(at: number) {
    this.setMeta('wakeAt', at)
    await this.ctx.storage.setAlarm(at)
  }

  async alarm() {
    const now = Date.now()
    const from = Math.max((this.meta<number>('wakeAt') ?? now) - 1, now - STALE)
    // Moved on first, so a retry cannot send the same reminder twice.
    this.setMeta('wakeAt', now + 1)
    for (const r of this.reminders(from, now)) await this.notify(r)
    await this.wakeAt(this.nextWake(now))
  }
}

function validZone(zone: unknown): zone is string {
  try {
    new Intl.DateTimeFormat('en', { timeZone: String(zone) })
    return typeof zone === 'string'
  } catch {
    return false
  }
}
