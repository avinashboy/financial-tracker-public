import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server'
import { env } from 'cloudflare:workers'
import { beat } from '../lib/idle'
import { b64, random, sha256, unb64 } from './crypto.server'

const DAY = 86_400_000
const LONGEST = 30 * DAY // signed out after a month, however much the website is used
const CHALLENGE_LIFE = 5 * 60_000
const SESSION = '__Host-ft'
const CHALLENGE = '__Host-ft-c'

type Passkey = { id: string; name: string; public_key: string; counter: number; transports: string; synced: number; created_at: number; used_at: number | null; touch: number }

/** The kill switch. Keys can be added only while this is exactly "false". "true", a typo or a missing setting all mean off. */
export const registrationOn = () => env.PASSKEY_SETUP_DONE === 'false'

const cookie = (name: string, value: string, maxAge: number) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`
const readCookie = (request: Request, name: string) =>
  (request.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(name + '='))?.slice(name.length + 1) ?? ''
const json = (value: unknown, status = 200, cookies: string[] = []) => {
  const r = Response.json(value, { status })
  cookies.forEach((c) => r.headers.append('set-cookie', c))
  return r
}
const refuse = () => json({ error: 'not_allowed' }, 401)

/* ---------- sessions: the browser holds a random token, the database only its hash ---------- */

export async function readSession(request: Request): Promise<{ keyId: string; keyName: string } | null> {
  const token = readCookie(request, SESSION)
  if (!token) return null
  const hash = await sha256(token)
  const now = Date.now()
  const minutes = await readIdle()
  const row = await env.DB.prepare('SELECT s.key_id, s.seen_at, p.name FROM sessions s JOIN passkeys p ON p.id = s.key_id WHERE s.hash = ? AND s.seen_at > ? AND s.created_at > ?')
    .bind(hash, now - idleFor(minutes), now - LONGEST).first<{ key_id: string; seen_at: number; name: string }>()
  if (!row) return null
  if (now - row.seen_at > beat(minutes)) await env.DB.prepare('UPDATE sessions SET seen_at = ? WHERE hash = ?').bind(now, hash).run()
  return { keyId: row.key_id, keyName: row.name }
}

async function startSession(keyId: string) {
  const token = random()
  const now = Date.now()
  const idle = idleFor(await readIdle())
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE seen_at < ? OR created_at < ?').bind(now - idle, now - LONGEST),
    env.DB.prepare('INSERT INTO sessions (hash, key_id, created_at, seen_at) VALUES (?, ?, ?, ?)').bind(await sha256(token), keyId, now, now),
  ])
  return [cookie(SESSION, token, LONGEST / 1000), cookie(CHALLENGE, '', 0)]
}

/** Minutes without activity before a session ends, on every device. */
export const readIdle = async () => (await env.DB.prepare("SELECT value FROM settings WHERE name = 'idle'").first<{ value: number }>())?.value ?? 30
/** The page may tell of activity a little late, so the server waits slightly longer than the page does. */
const idleFor = (minutes: number) => minutes * 60_000 + 2 * beat(minutes)
/** Sessions already over are deleted first, so a longer time never brings one back. */
export async function saveIdle(minutes: number) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE seen_at < ?').bind(Date.now() - idleFor(await readIdle())),
    env.DB.prepare("INSERT OR REPLACE INTO settings (name, value) VALUES ('idle', ?)").bind(minutes),
  ])
}

export async function signOut(request: Request) {
  const token = readCookie(request, SESSION)
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(await sha256(token)).run()
  return json({ ok: true }, 200, [cookie(SESSION, '', 0)])
}

/* ---------- one-time challenges ---------- */

async function keepChallenge(challenge: string, purpose: string) {
  const id = random()
  const now = Date.now()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM challenges WHERE expires_at < ?').bind(now),
    env.DB.prepare('INSERT INTO challenges (hash, challenge, purpose, expires_at) VALUES (?, ?, ?, ?)').bind(await sha256(id), challenge, purpose, now + CHALLENGE_LIFE),
  ])
  return cookie(CHALLENGE, id, CHALLENGE_LIFE / 1000)
}

/** Deleting while reading means each challenge works once, even when two requests race. */
async function takeChallenge(request: Request) {
  const id = readCookie(request, CHALLENGE)
  if (!id) return null
  return env.DB.prepare('DELETE FROM challenges WHERE hash = ? AND expires_at > ? RETURNING challenge, purpose')
    .bind(await sha256(id), Date.now()).first<{ challenge: string; purpose: string }>()
}

/* ---------- signing in ---------- */

const site = () => ({ origin: env.SITE_ORIGIN!, rpID: new URL(env.SITE_ORIGIN!).hostname })

/** Touch-only security keys (FIDO U2F) keep nothing on the key, so the site has to say which ones it knows. */
const touchKeys = async () => (await env.DB.prepare('SELECT id, transports FROM passkeys WHERE touch = 1').all<Passkey>()).results
/** Which ways of signing in the page offers. */
export async function waysIn() {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(touch), 0) AS touch FROM passkeys').first<{ n: number; touch: number }>()
  return { touch: !!row?.touch, passkey: !row?.touch || row.n > row.touch }
}

export async function signInOptions(request: Request) {
  const { touch } = (await request.json().catch(() => ({}))) as { touch?: boolean }
  if (touch === true) {
    const keys = await touchKeys()
    if (!keys.length) return refuse()
    const options = await generateAuthenticationOptions({ rpID: site().rpID, userVerification: 'discouraged', allowCredentials: keys.map((k) => ({ id: k.id, transports: JSON.parse(k.transports) })) })
    return json(options, 200, [await keepChallenge(options.challenge, 'login:touch')])
  }
  // No list of keys is given out: the device offers the ones it holds for this site.
  const options = await generateAuthenticationOptions({ rpID: site().rpID, userVerification: 'required' })
  return json(options, 200, [await keepChallenge(options.challenge, 'login')])
}

export async function signIn(request: Request) {
  const saved = await takeChallenge(request)
  const touch = saved?.purpose === 'login:touch'
  if (!saved || (!touch && saved.purpose !== 'login')) return refuse()
  try {
    const response = (await request.json()) as Parameters<typeof verifyAuthenticationResponse>[0]['response']
    const key = await env.DB.prepare('SELECT * FROM passkeys WHERE id = ?').bind(String(response.id)).first<Passkey>()
    // Only a key that was added as touch-only may skip the PIN, face or fingerprint.
    if (!key || !!key.touch !== touch) return refuse()
    const result = await verifyAuthenticationResponse({
      response, expectedChallenge: saved.challenge, expectedOrigin: site().origin, expectedRPID: site().rpID, requireUserVerification: !touch,
      credential: { id: key.id, publicKey: unb64(key.public_key), counter: key.counter, transports: JSON.parse(key.transports) },
    })
    if (!result.verified) return refuse()
    await env.DB.prepare('UPDATE passkeys SET counter = ?, used_at = ? WHERE id = ?').bind(result.authenticationInfo.newCounter, Date.now(), key.id).run()
    return json({ ok: true }, 200, await startSession(key.id))
  } catch (err) {
    console.warn('sign-in refused', err instanceof Error ? err.message : err)
    return refuse()
  }
}

/* ---------- adding a key: reachable only while the switch is on (see server.ts) ---------- */

/** A signed-in owner, or someone holding the one-time setup code. Gives the purpose to store, or null. */
async function mayRegister(request: Request, code: unknown) {
  if (await readSession(request)) return 'register'
  const secret = env.SETUP_CODE
  if (!secret || secret.length < 16 || typeof code !== 'string') return null
  const hash = await sha256(secret)
  // Comparing hashes gives nothing away through timing.
  if ((await sha256(code.trim())) !== hash) return null
  return (await env.DB.prepare('SELECT 1 FROM used_codes WHERE hash = ?').bind(hash).first()) ? null : 'register:' + hash
}

export async function registerOptions(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { code?: string; touch?: boolean }
  const purpose = await mayRegister(request, body.code)
  if (!purpose) return refuse()
  const touch = body.touch === true
  const { results } = await env.DB.prepare('SELECT id, transports FROM passkeys').all<Passkey>()
  const options = await generateRegistrationOptions({
    rpName: 'Financial Tracker', rpID: site().rpID, userName: 'owner', userDisplayName: 'Owner', userID: new TextEncoder().encode('financial-tracker-owner'),
    attestationType: 'none', excludeCredentials: results.map((k) => ({ id: k.id, transports: JSON.parse(k.transports) })),
    // A touch-only key stores nothing on itself, so it works even when its passkey storage is full.
    authenticatorSelection: touch ? { residentKey: 'discouraged', userVerification: 'discouraged', authenticatorAttachment: 'cross-platform' } : { residentKey: 'required', userVerification: 'required' },
  })
  return json(options, 200, [await keepChallenge(options.challenge, touch ? purpose + '|touch' : purpose)])
}

export async function register(request: Request) {
  const saved = await takeChallenge(request)
  if (!saved?.purpose.startsWith('register')) return refuse()
  const [purpose, how] = saved.purpose.split('|'), touch = how === 'touch'
  try {
    const body = (await request.json()) as { name: string; response: Parameters<typeof verifyRegistrationResponse>[0]['response'] }
    const result = await verifyRegistrationResponse({
      response: body.response, expectedChallenge: saved.challenge, expectedOrigin: site().origin, expectedRPID: site().rpID, requireUserVerification: !touch,
    })
    if (!result.verified) return refuse()
    const { credential, credentialBackedUp } = result.registrationInfo
    const codeHash = purpose.split(':')[1]
    const now = Date.now()
    // Both or neither: a code that was already used makes the whole batch fail.
    await env.DB.batch([
      ...(codeHash ? [env.DB.prepare('INSERT INTO used_codes (hash, used_at) VALUES (?, ?)').bind(codeHash, now)] : []),
      env.DB.prepare('INSERT INTO passkeys (id, name, public_key, counter, transports, synced, created_at, touch) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(credential.id, keyName(body.name), b64(credential.publicKey), credential.counter, JSON.stringify(credential.transports ?? []), credentialBackedUp ? 1 : 0, now, touch ? 1 : 0),
    ])
    return json({ ok: true }, 200, (await readSession(request)) ? [] : await startSession(credential.id))
  } catch (err) {
    console.warn('registration refused', err instanceof Error ? err.message : err)
    return refuse()
  }
}

/* ---------- managing keys ---------- */

const keyName = (v: unknown) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 60) || 'Passkey'

export async function listKeys(current: string) {
  const { results } = await env.DB.prepare('SELECT id, name, transports, synced, created_at, used_at, touch FROM passkeys ORDER BY created_at').all<Passkey>()
  return results.map((k) => {
    const via: string[] = JSON.parse(k.transports)
    const kind = k.touch ? 'Security key, touch only' : k.synced ? 'Synced passkey' : via.includes('internal') ? 'Passkey on one device' : 'Security key'
    return { id: k.id, name: k.name, kind, created: k.created_at, used: k.used_at, current: k.id === current }
  })
}

export const renameKey = (id: string, name: string) => env.DB.prepare('UPDATE passkeys SET name = ? WHERE id = ?').bind(keyName(name), id).run()

/** Never removes the last key, which would lock the owner out. */
export async function removeKey(id: string) {
  const r = await env.DB.prepare('DELETE FROM passkeys WHERE id = ? AND (SELECT COUNT(*) FROM passkeys) > 1').bind(id).run()
  if (r.meta.changes) await env.DB.prepare('DELETE FROM sessions WHERE key_id = ?').bind(id).run()
  return r.meta.changes > 0
}
