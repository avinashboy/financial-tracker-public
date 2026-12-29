import * as api from './api'
import { fakeApi, start } from './lib/fake'
import { APP, localApi, refresh as pull, send } from './lib/local'

/* Every page gets its data through this file, never from api.ts itself. While fake data is on, nothing here asks the server for anything. */

const KEY = 'fake'
const saved = () => (typeof document === 'undefined' ? null : localStorage.getItem(KEY))
const seed = saved()
/** Whether made-up records are shown in place of yours. It is kept in this browser until it is turned off, also after signing out. */
export const FAKE = seed !== null
if (seed !== null) start(Number(seed) || 1)

/** Loads the page again, so nothing real stays in its memory. The number makes the figures different each time. */
export function setFake(on: boolean) {
  if (on) localStorage.setItem(KEY, String(1 + Math.floor(Math.random() * 1e9)))
  else localStorage.removeItem(KEY)
  location.reload()
}
if (typeof document !== 'undefined') {
  // Other tabs follow, and so does a page the browser kept for its Back button.
  addEventListener('storage', (e) => { if ((e.key === KEY || e.key === null) && saved() !== seed) location.reload() })
  addEventListener('pageshow', (e) => { if (e.persisted && saved() !== seed) location.reload() })
}

export const {
  getBook, getOwed, getBills, getStatements, readStatement, readEmiPdf,
  getAiKey, putAiKey, dropAiKey, getYears, getScripts, putYear, dropYear, getActivity, getAgentLog, getTokens, addToken, dropToken, getKeys, putKey, dropKey,
} = FAKE ? (fakeApi as unknown as typeof api) : APP ? (localApi as unknown as typeof api) : api
/** The installed app keeps your records on the device. Fake data never touches them. */
export const LOCAL = APP && !FAKE
export { send }
export const refresh = async () => { if (!FAKE) await pull() }
