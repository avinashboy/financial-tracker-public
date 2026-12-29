import { env } from 'cloudflare:workers'
import type { YearLink } from '../lib/types'
import { hmac, random } from './crypto.server'
import { readSecret } from './secrets.server'

/** Errors the website may show. Anything else is logged here and reported only as "server_error". */
export class Known extends Error {}

/** The stand-in sheet that npm run dev starts. It is never used on Cloudflare. */
const PRACTICE = 'http://127.0.0.1:8787/exec'
const practice = (url: string) => url.startsWith('http://127.0.0.1:')
const local = () => import.meta.env.DEV || !!env.SITE_ORIGIN?.startsWith('http://localhost')
/** A published Apps Script web app. The practice sheet counts too, but only on this computer. */
export const isScript = (url: string) => /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+\/s|macros\/s)\/[\w-]{20,200}\/exec$/.test(url) || (local() && practice(url))

/** One signed request to an Apps Script. by is who asked for a change, for the sheet's History tab. secret is the script's own API_SECRET, which only it and this server know. */
export async function send<T>(url: string, secret: string | null | undefined, action: string, data: object, by = '', wait = 60_000): Promise<T> {
  if (!isScript(url)) throw new Known('not_connected')
  if (!secret) throw new Known('no_secret')
  for (let attempt = 0; ; attempt++) {
    const payload = JSON.stringify({ action, data, by, ts: Date.now(), nonce: random(24) })
    let answer: { ok: boolean; data: T; error?: string }
    try {
      const r = await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(wait),
        body: JSON.stringify({ payload, sig: await hmac(secret, payload) }),
      })
      answer = await r.json()
    } catch (err) {
      console.error('sheet request failed', action, err instanceof Error ? err.name : '') // never the message, which may quote the answer
      throw new Known('no_answer')
    }
    if (answer.ok) return answer.data
    if (answer.error === 'busy' && attempt < 2) continue
    console.warn('sheet refused', action, answer.error)
    throw new Known(answer.error || 'server_error')
  }
}

/* ---------- which script each year uses ---------- */

export const addYear = (l: YearLink) => env.DB.prepare('INSERT OR REPLACE INTO years (year, sheet, script) VALUES (?, ?, ?)').bind(l.year, l.sheet, l.script)

/** The name a year's API secret is kept under. */
export const secretName = (year: number) => `sheet ${year}`
/** The API secret of a year's script, opened for one use. It must never be sent to the browser. The practice sheet uses the one in .dev.vars. */
export const secretOf = async (l: Pick<YearLink, 'year' | 'script'>) => (await readSecret(secretName(l.year))) ?? (isScript(l.script) && practice(l.script) ? env.API_SECRET : null)

/** Every linked year, oldest first. The secrets are left out, because the browser gets this list. */
export async function readYears(): Promise<YearLink[]> {
  const { results } = await env.DB.prepare('SELECT year, sheet, script FROM years ORDER BY year').all<YearLink>()
  if (results.length || !local()) return results
  // On this computer, nothing is linked yet: start with the practice sheet, if it is running.
  const known = (await send<{ year: number; sheet: string }[]>(PRACTICE, env.API_SECRET, 'years', {}).catch(() => [])).map((k) => ({ ...k, script: PRACTICE }))
  if (known.length) await env.DB.batch(known.map(addYear))
  return known
}

export const ask = async <T,>(l: YearLink, action: string, data: object, by = '') => send<T>(l.script, await secretOf(l), action, data, by)
/** A request about one year, sent to that year's script. */
export async function sheet<T>(action: string, data: { year: number; [k: string]: unknown }, by = ''): Promise<T> {
  const link = (await readYears()).find((l) => l.year === data.year)
  if (!link) throw new Known('bad_year')
  return ask<T>(link, action, data, by)
}
