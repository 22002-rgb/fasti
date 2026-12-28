/** Web push: RFC 8291 encryption and RFC 8292 (VAPID) sender identity. */
export interface Subscription {
  endpoint: string
  keys: { p256dh: string; auth: string }
}
export interface VapidKeys {
  publicKey: string
  privateJwk: JsonWebKey
}

const utf8 = (s: string) => new TextEncoder().encode(s)
export const toB64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

function join(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

export async function newVapidKeys(): Promise<VapidKeys> {
  const pair = (await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'],
  )) as CryptoKeyPair
  return {
    publicKey: toB64url((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer),
    privateJwk: (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey,
  }
}

async function hkdf(secret: BufferSource, salt: BufferSource, info: Uint8Array, bytes: number) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt, info: info as BufferSource }, key, bytes * 8,
    ),
  )
}

export async function encrypt(sub: Subscription, message: string): Promise<Uint8Array<ArrayBuffer>> {
  const theirs = fromB64url(sub.keys.p256dh)
  const theirKey = await crypto.subtle.importKey(
    'raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, [],
  )
  const pair = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'],
  )) as CryptoKeyPair
  const ours = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer)
  const shared = await crypto.subtle.deriveBits(
    // The Workers type names this field differently from the runtime, which takes "public".
    { name: 'ECDH', public: theirKey } as never,
    pair.privateKey, 256,
  )
  const secret = await hkdf(
    shared, fromB64url(sub.keys.auth), join(utf8('WebPush: info\0'), theirs, ours), 32,
  )
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await hkdf(secret, salt, utf8('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(secret, salt, utf8('Content-Encoding: nonce\0'), 12)
  const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt'])
  const body = new Uint8Array(
    // The trailing 2 marks the last record.
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, join(utf8(message), new Uint8Array([2]))),
  )
  const size = new Uint8Array([0, 0, 16, 0])
  return join(salt, size, new Uint8Array([ours.length]), ours, body)
}

export async function vapidHeader(keys: VapidKeys, endpoint: string, subject: string, now = Date.now()) {
  const part = (o: unknown) => toB64url(utf8(JSON.stringify(o)))
  const token = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({
    aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject,
  })}`
  const key = await crypto.subtle.importKey(
    'jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'],
  )
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(token))
  return `vapid t=${token}.${toB64url(sig)}, k=${keys.publicKey}`
}

/** Returns false when the device no longer wants messages and should be forgotten. */
export async function send(sub: Subscription, keys: VapidKeys, subject: string, message: string) {
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      authorization: await vapidHeader(keys, sub.endpoint, subject),
      'content-encoding': 'aes128gcm',
      'content-type': 'application/octet-stream',
      ttl: '3600',
      urgency: 'high',
    },
    body: await encrypt(sub, message),
  })
  if (!res.ok) console.warn('push refused', res.status)
  return res.status !== 404 && res.status !== 410
}
