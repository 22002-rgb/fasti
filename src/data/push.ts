import { api } from './api'

/** Whether this device can show notifications: 'none' cannot, 'blocked' was refused in the browser. */
export type PushState = 'none' | 'blocked' | 'off' | 'on'

export async function pushState(): Promise<PushState> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'none'
  if (Notification.permission === 'denied') return 'blocked'
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ? 'on' : 'off'
}

export const testPush = () => api('push/test', {})

export async function allowPush() {
  if ((await Notification.requestPermission()) !== 'granted') return
  const reg = await navigator.serviceWorker.ready
  const { key } = await api<{ key: string }>('push/key')
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  await api('push/subscribe', { subscription: sub.toJSON() })
  await testPush()
}

export async function stopPush() {
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
  if (!sub) return
  await api('push/unsubscribe', { endpoint: sub.endpoint })
  await sub.unsubscribe()
}
