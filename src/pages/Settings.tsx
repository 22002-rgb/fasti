import { startAuthentication, startRegistration } from '@simplewebauthn/browser'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { TABLES } from '../../shared/records'
import { formatTime } from '../../shared/time'
import { api, ApiError } from '../data/api'
import { db } from '../data/db'
import { DEFAULT_HOURS, getDailyTime, getHours, getUsualReminder, setDailyTime, setHours, setUsualReminder } from '../data/prefs'
import { allowPush, type PushState, pushState, stopPush, testPush } from '../data/push'
import { isSignedIn, onSyncState, signedIn, signOut, sync, syncState, unsentCount } from '../data/sync'
import { useApp } from '../ui/app'
import { Bar } from '../ui/Shell'
import { MaybeTimeBox, RemindBox, TimeBox } from '../ui/typed'

/** Browsers name these errors. The passkey library keeps the browser's own name. */
const PASSKEY_ERRORS: Record<string, string> = {
  InvalidStateError: 'This device already has your passkey. Press "Sign in with your passkey".',
  NotAllowedError: 'The passkey request was cancelled or timed out.',
  AbortError: 'The passkey request was cancelled or timed out.',
  ConstraintError: 'This device needs a screen lock, such as a PIN or fingerprint, before it can hold a passkey.',
  NotSupportedError: 'This browser or device cannot make a passkey for Fasti.',
  TypeError: 'No connection to the server. Please try again when online.',
}
const plainError = (e: unknown) => {
  if (e instanceof ApiError) return e.message
  const name = e instanceof Error ? e.name : 'unknown'
  return PASSKEY_ERRORS[name] ?? `That did not work (${name}). Please try again.`
}

async function register(code?: string) {
  const options = await api<any>('auth/register/start', { code })
  const response = await startRegistration({ optionsJSON: options })
  return api<{ codes?: string[] }>('auth/register/finish', { response, code })
}
async function login() {
  const options = await api<any>('auth/login/start', {})
  await api('auth/login/finish', { response: await startAuthentication({ optionsJSON: options }) })
}

const STATES = {
  off: 'Starting', syncing: 'Syncing', synced: 'Up to date',
  waiting: 'Waiting for a connection. Changes are safe on this device.', 'signed-out': 'Signed out',
}

function Codes({ codes, onSaved }: { codes: string[]; onSaved: () => void }) {
  return (
    <section className="box" aria-label="Recovery codes">
      <h2>Save your recovery codes</h2>
      <p>If you lose your passkey, one of these lets you back in. Each works once. Keep them in your password manager. They are not shown again, and nobody, including Claude, should ask you for them.</p>
      <pre>{codes.join('\n')}</pre>
      <button type="button" onClick={() => void navigator.clipboard.writeText(codes.join('\n'))}>Copy</button>{' '}
      <button type="button" className="primary" onClick={onSaved}>I have saved them</button>
    </section>
  )
}

function Notifications() {
  const { say, run } = useApp()
  const usual = useLiveQuery(getUsualReminder) ?? null
  const daily = useLiveQuery(getDailyTime) ?? null
  const [state, setState] = useState<PushState | null>(null)
  const check = async () => setState(await pushState())
  useEffect(() => void check(), [])
  const attempt = async (work: () => Promise<unknown>) => {
    try {
      await work()
    } catch (e) {
      say(plainError(e))
    }
    await check()
  }
  return (
    <section className="box" aria-label="Notifications">
      <h2>Notifications</h2>
      <p>For what is left of your must dos, and for blocks with a reminder.</p>
      {state === 'none' && <p>This browser cannot receive them. On a phone, install Fasti to the home screen first.</p>}
      {state === 'blocked' && <p>They are blocked for this site. Allow them in the browser's site settings, then come back.</p>}
      {state === 'off' && <button type="button" className="primary" onClick={() => void attempt(allowPush)}>Allow on this device</button>}
      {state === 'on' && (
        <>
          <button type="button" onClick={() => void attempt(testPush)}>Send a test</button>{' '}
          <button type="button" onClick={() => void attempt(stopPush)}>Stop on this device</button>
          {/Android/.test(navigator.userAgent) && (
            <details className="more">
              <summary>No sound or buzz?</summary>
              <ol>
                <li>Press Send a test, then press and hold the notification.</li>
                <li>Choose Default or Alerting, not Silent.</li>
                <li>Open its settings to pick a sound, and turn on vibration and Pop on screen.</li>
              </ol>
              <p>Android keeps these for each app, so Fasti cannot set them for you.</p>
            </details>
          )}
        </>
      )}
      <MaybeTimeBox label="Tell me what is left of the day at" placeholder="Never" value={daily} hint="such as 9pm. Nothing is sent once the day is won." onChange={(v) => void run(setDailyTime(v))} />
      <RemindBox label="Remind me before every block" value={usual} hint="such as 10m. Any block can have its own." onChange={(v) => void run(setUsualReminder(v !== null && v < 0 ? null : v))} />
    </section>
  )
}

function Hours() {
  const { run } = useApp()
  const hours = useLiveQuery(getHours) ?? DEFAULT_HOURS
  // The timeline is ruled in whole hours.
  const whole = (m: number) => Math.round(m / 60) * 60
  return (
    <section className="box" aria-label="Hours shown">
      <h2>Hours shown</h2>
      <div className="pair">
        <TimeBox label="From" value={hours.from} hint={`before ${formatTime(hours.to)}`} onChange={(m) => whole(m) < hours.to && void run(setHours({ ...hours, from: whole(m) }))} />
        <TimeBox label="To" value={hours.to} hint={`after ${formatTime(hours.from)}`} onChange={(m) => whole(m) > hours.from && void run(setHours({ ...hours, to: whole(m) }))} />
      </div>
    </section>
  )
}

export function Settings() {
  const inside = useLiveQuery(isSignedIn)
  const state = useSyncExternalStore(onSyncState, syncState)
  const [claimed, setClaimed] = useState<boolean | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [link, setLink] = useState<{ code: string; minutes: number } | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [leaving, setLeaving] = useState<number | null>(null)

  useEffect(() => {
    api<{ claimed: boolean }>('auth/status').then((s) => setClaimed(s.claimed), () => setClaimed(null))
  }, [inside])

  const attempt = async (work: () => Promise<unknown>) => {
    setBusy(true)
    setProblem(null)
    try {
      await work()
    } catch (e) {
      setProblem(plainError(e))
    } finally {
      setBusy(false)
    }
  }
  const enter = (work: () => Promise<{ codes?: string[] } | void>) =>
    attempt(async () => {
      const result = await work()
      if (result?.codes) setCodes(result.codes)
      setTyped('')
      await signedIn()
    })
  const download = async () => {
    const all = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await db.table(t).toArray()])))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(all, null, 2)], { type: 'application/json' }))
    a.download = 'fasti.json'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <>
      <Bar title="Settings" />
      <main className="page settings" data-keep={busy || codes || link || typed ? '' : undefined}>
        {codes && <Codes codes={codes} onSaved={() => setCodes(null)} />}
        <section className="box" aria-label="Sync">
          <h2>Sync</h2>
          {problem && <p role="alert" className="problem">{problem}</p>}
          {inside ? (
            <>
              <p role="status">{STATES[state]}</p>
              <button type="button" onClick={() => void sync()}>Sync now</button>
              <h3>Add another device</h3>
              {link ? (
                <p>On the other device, open Fasti, go to Settings and enter <strong>{link.code}</strong>. It works once, within {link.minutes} minutes.</p>
              ) : (
                <button type="button" disabled={busy} onClick={() => void attempt(async () => setLink(await api('auth/link', {})))}>Get a code</button>
              )}
              <h3>This device</h3>
              <button type="button" disabled={busy} onClick={() => void attempt(async () => setCodes((await api<{ codes: string[] }>('auth/recovery', {})).codes))}>New recovery codes</button>{' '}
              {leaving === null ? (
                <button type="button" onClick={() => void attempt(async () => { await sync(); setLeaving(await unsentCount()) })}>Sign out</button>
              ) : (
                <>
                  <p>{leaving ? `${leaving} changes have not been sent and would be lost. ` : ''}Signing out clears Fasti from this device. The synced copy stays.</p>
                  <button type="button" onClick={() => void attempt(signOut)}>Sign out and clear</button>{' '}
                  <button type="button" onClick={() => setLeaving(null)}>Stay signed in</button>
                </>
              )}
            </>
          ) : claimed === null ? (
            <p>Sign-in needs a connection. Everything else works without one.</p>
          ) : claimed ? (
            <>
              <button type="button" className="primary" disabled={busy} onClick={() => void enter(login)}>Sign in with your passkey</button>
              <form onSubmit={(e) => { e.preventDefault(); void enter(() => register(typed)) }}>
                <label>
                  Only if that finds no passkey: enter a code from your other device, or a recovery code
                  <input value={typed} required autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(e) => setTyped(e.target.value)} />
                </label>
                <button type="submit" disabled={busy}>Add this device</button>
              </form>
            </>
          ) : (
            <>
              <p>Nobody has claimed this Fasti yet. The first passkey made becomes its owner. A passkey is your fingerprint, face or screen lock, so there is no password.</p>
              <button type="button" className="primary" disabled={busy} onClick={() => void enter(() => register())}>Create your passkey</button>
            </>
          )}
        </section>
        {inside ? <Notifications /> : <section className="box" aria-label="Notifications"><h2>Notifications</h2><p>Sign in first, so the server knows when to send them.</p></section>}
        <Hours />
        <section className="box" aria-label="Your data">
          <h2>Your data</h2>
          <p>A copy of everything on this device, as a file.</p>
          <button type="button" onClick={() => void download()}>Download a copy</button>
        </section>
      </main>
    </>
  )
}
