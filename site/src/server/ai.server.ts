import { env } from 'cloudflare:workers'
import { readSecret, saveSecret } from './secrets.server'
import { Known } from './sheet.server'

export const MAX_PAGES = 15
/** Any model on OpenRouter that reads pictures and supports structured outputs. OPENROUTER_MODEL replaces it. */
const MODEL = 'anthropic/claude-sonnet-5.6'

const API = 'https://openrouter.ai/api/v1'
export const KEY = 'openrouter'
/** Saves the key once OpenRouter has said that it works. */
export async function saveKey(key: string) {
  let r: Response, answer: { data?: { is_management_key?: boolean; is_provisioning_key?: boolean } }
  try {
    r = await fetch(API + '/key', { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) })
    answer = await r.json()
  } catch {
    throw new Known('ai_unchecked')
  }
  // A management key can make other keys but can not read a statement.
  if (r.status === 401 || r.status === 403 || answer.data?.is_management_key || answer.data?.is_provisioning_key) throw new Known('ai_wrong')
  if (!r.ok || !answer.data) throw new Known('ai_unchecked')
  await saveSecret(KEY, key)
}

export const money = (description: string) => ({ type: ['number', 'null'], description })
export const day = (description: string) => ({ type: 'string', description: `${description} As YYYY-MM-DD, or empty if it is not shown.` })
export const object = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })

/** Names this app in OpenRouter's activity list. It needs an address for that. Hidden keeps a new app out of its public lists, and only counts on the very first request. */
const from = () => ({ 'HTTP-Referer': env.SITE_ORIGIN || 'http://localhost:3000', 'X-OpenRouter-Title': 'Financial Tracker', 'X-OpenRouter-App-Visibility': 'hidden' })

/** Has the pages read through OpenRouter, and returns what tidy keeps of the answer. Only providers that keep nothing and train on nothing may answer. Nothing is stored or logged here. */
export async function readWith<T>(pages: string[], task: string, name: string, schema: unknown, tidy: (v: Record<string, unknown>) => T): Promise<T> {
  const key = await readSecret(KEY)
  if (!key) throw new Known('ai_unset')
  let r: Response, answer: { error?: { code?: number }; choices?: { finish_reason?: string; message?: { content?: string } }[] }
  try {
    r = await fetch(API + '/chat/completions', {
      method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', ...from() }, signal: AbortSignal.timeout(240_000),
      body: JSON.stringify({
        model: env.OPENROUTER_MODEL || MODEL, max_tokens: 40_000,
        messages: [{ role: 'user', content: [{ type: 'text', text: task }, ...pages.map((url) => ({ type: 'image_url', image_url: { url } }))] }],
        response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } },
        provider: { zdr: true, data_collection: 'deny', require_parameters: true },
      }),
    })
    answer = await r.json()
  } catch (err) {
    console.error('PDF reading failed', err instanceof Error ? err.name : '')
    throw new Known('ai_failed')
  }
  const code = r.ok ? answer.error?.code : r.status, choice = answer.choices?.[0]
  if (code) {
    console.error('PDF reading refused', code) // never the message, which may quote the PDF
    throw new Known(code === 401 || code === 403 ? 'ai_refused' : code === 402 ? 'ai_credit' : code === 429 ? 'ai_later' : 'ai_failed')
  }
  if (choice?.finish_reason === 'length') throw new Known('ai_long')
  try {
    return tidy(JSON.parse((choice?.message?.content ?? '').replace(/^\s*```(?:json)?|```\s*$/g, '')))
  } catch {
    throw new Known('ai_failed')
  }
}

export const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '')
export const date = (v: unknown) => { const s = text(v, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00Z').toJSON()?.startsWith(s) ? s : '' }
export const number = (v: unknown) => (typeof v === 'number' && Math.abs(v) <= 1e10 ? Math.round(v * 100) / 100 : null)
