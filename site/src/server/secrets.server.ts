import { env } from 'cloudflare:workers'
import { b64, unb64 } from './crypto.server'
import { Known } from './sheet.server'

/* Keys for other services, and the API secret of each year's sheet. The database holds only encrypted text. What opens it is made from ENCRYPTION_KEY, a setting of this server, so neither is of use without the other. */

const text = new TextEncoder()
async function lock(use: 'encrypt' | 'decrypt') {
  if (!env.ENCRYPTION_KEY || env.ENCRYPTION_KEY.length < 32) throw new Known('no_encryption')
  const base = await crypto.subtle.importKey('raw', text.encode(env.ENCRYPTION_KEY), 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: text.encode('financial-tracker'), info: text.encode('secrets v1') }, base, { name: 'AES-GCM', length: 256 }, false, [use])
}
// The name is part of what is sealed, so one secret can not be put in the place of another.
const seal = (name: string, iv: Uint8Array<ArrayBuffer>) => ({ name: 'AES-GCM', iv, additionalData: text.encode(name) })

/** The change that saves a secret, so it can be saved together with something else. */
export async function putSecret(name: string, value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), sealed = await crypto.subtle.encrypt(seal(name, iv), await lock('encrypt'), text.encode(value))
  return env.DB.prepare('INSERT OR REPLACE INTO secrets (name, data, created) VALUES (?, ?, ?)').bind(name, `${b64(iv)}.${b64(new Uint8Array(sealed))}`, Date.now())
}
export async function saveSecret(name: string, value: string) {
  await (await putSecret(name, value)).run()
  // Saved means it can be used, so it is read back once.
  if ((await readSecret(name)) !== value) throw new Error('not saved')
}
/** Asks the database for the encrypted text and opens it here, for one use. It must never be sent to the browser or logged. */
export async function readSecret(name: string): Promise<string | null> {
  const row = await env.DB.prepare('SELECT data FROM secrets WHERE name = ?').bind(name).first<{ data: string }>()
  if (!row) return null
  const key = await lock('decrypt'), [iv, sealed] = row.data.split('.')
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt(seal(name, unb64(iv)), key, unb64(sealed)))
  } catch {
    throw new Known(name === 'openrouter' ? 'ai_locked' : 'sheet_locked') // ENCRYPTION_KEY is not the one it was saved with
  }
}
export const secretSaved = async (name: string) => (await env.DB.prepare('SELECT created FROM secrets WHERE name = ?').bind(name).first<{ created: number }>())?.created ?? null
export const deleteSecret = (name: string) => env.DB.prepare('DELETE FROM secrets WHERE name = ?').bind(name)
export const removeSecret = (name: string) => deleteSecret(name).run()

/** What the installed app locks the records on its device with. It is made from ENCRYPTION_KEY each time, so it is saved nowhere, and a device that is signed out cannot open them. */
export async function boxKey() {
  if (!env.ENCRYPTION_KEY || env.ENCRYPTION_KEY.length < 32) throw new Known('no_encryption')
  const base = await crypto.subtle.importKey('raw', text.encode(env.ENCRYPTION_KEY), 'HKDF', false, ['deriveBits'])
  return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: text.encode('financial-tracker'), info: text.encode('device records v1') }, base, 256)))
}
