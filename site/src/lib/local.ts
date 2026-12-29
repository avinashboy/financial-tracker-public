import * as api from '../api'
import { remake, type Job, type Made } from './jobs'
import type { Bill, Book, Owed, Statement, YearLink } from './types'

/*
 * The records on this device, for the installed app only. In a browser the website works straight with the Google Sheet and none of this runs.
 *
 * What the sheet said last (base) and the changes made since (queue) are kept apart. The screen shows the base with the queue on top.
 * A backup sends the queue, oldest first. A change leaves the queue only when the sheet has answered about it, in the same step that puts it into the base.
 * So closing the app or losing the connection at any moment loses nothing, and the script skips a change it already has.
 *
 * Everything about your records is encrypted. The key comes from the server after signing in and is only ever in this page's memory.
 */

/** Opened from its own icon, and not as a tab in a browser. */
export const APP = typeof window !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || (navigator as { standalone?: boolean }).standalone === true) && 'indexedDB' in window && !!navigator.locks

export type Every = 'day' | 'week' | 'month'
export interface Refused { id: number; made: Made; error: string }
/** on is false while the app works like the website, and why says the reason. */
export interface Backup { on: boolean; why: string; every: Every; last: number; waiting: number; refused: Refused[]; running: boolean; problem: string }
export const NONE: Backup = { on: false, why: '', every: 'day', last: 0, waiting: 0, refused: [], running: false, problem: '' }

/* ---------- the database ---------- */

type Sealed = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }
type Store = 'meta' | 'base' | 'queue' | 'refused'
interface Meta { device: string; every: Every; last: number }

let db: IDBDatabase, key: CryptoKey
const ask = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('tracker', 1)
  r.onupgradeneeded = () => { r.result.createObjectStore('meta'); r.result.createObjectStore('base'); r.result.createObjectStore('queue', { autoIncrement: true }); r.result.createObjectStore('refused', { autoIncrement: true }) }
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
})
/** All of it is written, or none. */
const write = (stores: Store[], work: (s: (n: Store) => IDBObjectStore) => void) => new Promise<void>((ok, no) => {
  const t = db.transaction(stores, 'readwrite', { durability: 'strict' })
  t.oncomplete = () => ok()
  t.onerror = t.onabort = () => no(t.error ?? new Error('not_kept'))
  work((n) => t.objectStore(n))
})

const text = new TextEncoder()
/** The name is sealed in, so one part can not be put in the place of another. */
const seal = async (name: string, v: unknown): Promise<Sealed> => {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: text.encode(name) }, key, text.encode(JSON.stringify(v))) }
}
const unseal = async <T,>(name: string, s: Sealed): Promise<T> => {
  try {
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: s.iv, additionalData: text.encode(name) }, key, s.data)))
  } catch {
    throw new Error('box_locked') // ENCRYPTION_KEY is not the one it was kept with
  }
}
/** JSON turns undefined in a list into null, which means something else for a job. So the ones at the end are left out. */
const plain = ([name, args]: Made): Made => { const a = [...args]; while (a.length && a.at(-1) === undefined) a.pop(); return [name, a] }

interface Waiting { seq: number; job: Job }
/** The base and the queue as they were at one moment. */
async function look(names?: string[]) {
  const t = db.transaction(['base', 'queue']), base = t.objectStore('base'), queue = t.objectStore('queue')
  const keys = names ? Promise.resolve(names) : ask(base.getAllKeys()).then((k) => k as string[])
  const [ks, seqs, ops, all] = await Promise.all([keys, ask(queue.getAllKeys()), ask(queue.getAll()), names ? Promise.all(names.map((n) => ask(base.get(n)))) : ask(base.getAll())])
  const kept = new Map<string, unknown>()
  await Promise.all(ks.map(async (k, i) => { if (all[i]) kept.set(k, await unseal(k, all[i])) }))
  return { kept, queue: await Promise.all(ops.map(async (o, i): Promise<Waiting> => ({ seq: seqs[i] as number, job: remake(await unseal<Made>('queue', o)) }))) }
}

/** What a job does to one part of the records. */
function apply(name: string, value: unknown, j: Job): unknown {
  if (name.startsWith('book:')) return j.apply && (!j.year || name === `book:${j.year}`) ? j.apply(value as Book) : value
  const change = name === 'owed' ? j.owed : name === 'bills' ? j.bills : j.statements
  return change ? (change as (v: unknown) => unknown)(value) : value
}

/* ---------- what the page is told ---------- */

let state = NONE
const watchers = new Set<() => void>(), fresh = new Set<() => void>()
export const watch = (f: () => void) => { watchers.add(f); return () => { watchers.delete(f) } }
export const now = () => state
/** Called when the records may have changed other than by this page's own change. */
export const onFresh = (f: () => void) => { fresh.add(f); return () => { fresh.delete(f) } }
const say = (s: Partial<Backup>) => { state = { ...state, ...s }; watchers.forEach((f) => f()) }

const meta = () => ask(db.transaction('meta').objectStore('meta').get('app')) as Promise<Meta>
async function count() {
  const t = db.transaction(['queue', 'refused', 'meta']), refused = t.objectStore('refused')
  const [waiting, ids, list, m] = await Promise.all([ask(t.objectStore('queue').count()), ask(refused.getAllKeys()), ask(refused.getAll()), ask(t.objectStore('meta').get('app')) as Promise<Meta>])
  say({ waiting, every: m.every, last: m.last, refused: await Promise.all(list.map(async (r, i) => ({ id: ids[i] as number, ...(await unseal<Omit<Refused, 'id'>>('refused', r)) }))) })
}
// Another window of the app changed something.
const line = APP ? new BroadcastChannel('tracker') : null
if (line) line.onmessage = () => { if (state.on) void count().then(() => fresh.forEach((f) => f()), () => {}) }
const told = async () => { await count(); line?.postMessage(0) }

/* ---------- starting ---------- */

let starting: Promise<boolean> | undefined
/** Whether the records are kept on this device. The first time, every sheet must have a script that can take a backup. */
export const ready = () => (starting ??= start().catch((err) => { starting = undefined; throw err }))
async function start() {
  if (!APP) return false
  try { db = await open() } catch { say({ why: 'This device does not let the app keep records, so it works directly with your Google Sheet.' }); return false }
  let m = await meta()
  if (!m) {
    // Nothing is kept yet, so when something is missing the app can simply work like the website.
    const scripts = await api.getScripts(), old = scripts.filter((s) => s.version !== null && s.version < 15).map((s) => s.year)
    if (old.length) { say({ why: `The script in your ${old.join(' and ')} sheet is too old for backups, so the app works directly with your Google Sheet. Update it as shown under Years, then open the app again.` }); return false }
    if (!scripts.length || scripts.some((s) => s.version === null)) { say({ why: 'A sheet did not answer, so the app works directly with your Google Sheet for now. Open the app again later.' }); return false }
  }
  let secret: string
  try {
    secret = (await api.getBoxKey()).key
  } catch (err) {
    if (m || !String(err).includes('no_encryption')) throw err
    say({ why: 'ENCRYPTION_KEY is not set for the website, so records cannot be kept safely on this device. The app works directly with your Google Sheet.' })
    return false
  }
  key = await crypto.subtle.importKey('raw', Uint8Array.from(atob(secret.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), 'AES-GCM', false, ['encrypt', 'decrypt'])
  if (!m) {
    m = { device: crypto.randomUUID(), every: 'day', last: Date.now() }
    await write(['meta'], (s) => { s('meta').put(m, 'app') })
    // Asks the browser not to clear this when the device runs low on space.
    void navigator.storage?.persist?.().catch(() => {})
  } else {
    try {
      await look()
      await count()
    } catch (err) {
      const t = db.transaction(['queue', 'refused']), left = (await Promise.all([ask(t.objectStore('queue').count()), ask(t.objectStore('refused').count())])).some(Boolean)
      if (left) throw err // changes that are nowhere else are never thrown away
      await write(['base'], (s) => { s('base').clear() })
    }
  }
  await count()
  say({ on: true, why: '' })
  return true
}

/* ---------- reading ---------- */

/** One backup, or one reading of the sheets, at a time, in all windows of the app. */
const alone = <T,>(work: () => Promise<T>) => navigator.locks.request('tracker', work) as Promise<T>

async function part<T>(name: string, read: () => Promise<T>): Promise<T> {
  if (!(await look([name])).kept.has(name)) {
    // The first time, it comes from the sheet.
    await alone(async () => {
      if ((await look([name])).kept.has(name)) return
      const s = await seal(name, await read())
      await write(['base'], (t) => { t('base').put(s, name) })
    })
  }
  const { kept, queue } = await look([name])
  return queue.reduce((v, w) => apply(name, v, w.job), kept.get(name)) as T
}

let filled = false
/** The years that were never opened are fetched too, so all of them are on the device. */
function fill(years: number[]) {
  if (filled) return
  filled = true
  void (async () => { for (const year of years) await part(`book:${year}`, () => api.getBook({ data: { year } })) })().catch(() => { filled = false })
}

/** Reads everything that is kept from the sheets again. Changes that are not backed up yet stay on top of it. */
export const pull = () => alone(async () => {
  const { kept } = await look(), links = (await api.getYears()).map((l) => l.year), years = [...new Set([...links, ...[...kept.keys()].filter((k) => k.startsWith('book:')).map((k) => Number(k.slice(5)))])]
  const parts: [string, unknown][] = await Promise.all([
    ...years.map(async (year): Promise<[string, unknown]> => [`book:${year}`, await api.getBook({ data: { year } })]),
    api.getOwed().then((v): [string, unknown] => ['owed', v]), api.getBills().then((v): [string, unknown] => ['bills', v]), api.getStatements().then((v): [string, unknown] => ['statements', v]),
  ])
  const sealed = await Promise.all(parts.map(async ([n, v]) => [n, await seal(n, v)] as const))
  await write(['base'], (t) => { for (const [n, s] of sealed) t('base').put(s, n) })
}).then(async () => { await told(); fresh.forEach((f) => f()) })

/* ---------- changing ---------- */

/** Keeps a change on the device until the next backup. */
export async function keep(j: Job) {
  const s = await seal('queue', plain(j.made!))
  await write(['queue'], (t) => { t('queue').add(s) })
  await told()
  setTimeout(() => void auto(), 0)
}

/** Settles what the sheet answered: saved changes go into the base, and refused ones are set aside for you to decide. */
async function settle(results: { seq: number; error: string }[]) {
  const { kept, queue } = await look(), said = new Map(results.map((r) => [r.seq, r.error])), about = queue.filter((w) => said.has(w.seq))
  for (const w of about) if (!said.get(w.seq)) for (const [n, v] of kept) kept.set(n, apply(n, v, w.job))
  const base = await Promise.all([...kept].map(async ([n, v]) => [n, await seal(n, v)] as const))
  const refused = await Promise.all(about.filter((w) => said.get(w.seq)).map((w) => seal('refused', { made: plain(w.job.made!), error: said.get(w.seq) })))
  await write(['base', 'queue', 'refused'], (t) => {
    for (const [n, s] of base) t('base').put(s, n)
    for (const s of refused) t('refused').add(s)
    for (const w of about) t('queue').delete(w.seq)
  })
}

let running: Promise<void> | undefined
/** Sends every waiting change to the sheets, then reads the sheets again. */
export const backUp = () => (running ??= (async () => {
  say({ running: true, problem: '' })
  try {
    await alone(async () => {
      const { device } = await meta()
      for (;;) {
        const { queue } = await look([])
        if (!queue.length) break
        const { results, error } = await api.pushChanges({ data: { device, ops: queue.slice(0, 100).map(({ seq, job: { call: [fn, data] } }) => ({ seq, fn, data })) } })
        await settle(results)
        await told()
        if (error || !results.length) throw new Error(error || 'no_answer')
      }
      const m = await meta(), next = { ...m, last: Date.now() }
      await write(['meta'], (t) => { t('meta').put(next, 'app') })
    })
    await pull()
  } catch (err) {
    say({ problem: err instanceof Error ? err.message : 'no_answer' })
    throw err
  } finally {
    running = undefined
    say({ running: false })
    await told().catch(() => {})
    fresh.forEach((f) => f())
  }
})())

/** Once a day on another day, once a week after 7 days, or once a month on the same day of the next month. */
export function isDue(every: Every, last: number, at = Date.now()) {
  const l = new Date(last), n = new Date(at)
  if (every === 'day') return n.toDateString() !== l.toDateString() && at > last
  if (every === 'week') return at - last >= 7 * 86_400_000
  const end = new Date(l.getFullYear(), l.getMonth() + 2, 0).getDate()
  return at >= new Date(l.getFullYear(), l.getMonth() + 1, Math.min(l.getDate(), end), l.getHours(), l.getMinutes()).getTime()
}
let tried = 0
/** Backs up when it is time. It is looked at when the app opens, comes back to the front or is online again, and after a change. It never runs by itself in between, so it does not keep anyone signed in. */
export async function auto() {
  if (!state.on || running || !navigator.onLine || Date.now() - tried < 5 * 60_000 || !isDue(state.every, state.last)) return
  tried = Date.now()
  await backUp().catch(() => {}) // Settings shows the problem, and it is tried again
}
if (APP) {
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void auto() })
  addEventListener('online', () => void auto())
}

export async function setEvery(every: Every) {
  const m = { ...(await meta()), every }
  await write(['meta'], (t) => { t('meta').put(m, 'app') })
  await told()
}
/** Takes a refused change off the list for good. */
export async function discard(id: number) {
  await write(['refused'], (t) => { t('refused').delete(id) })
  await told()
}
/** Puts a refused change back in the queue. An entry that was changed or deleted in the sheet meanwhile is replaced with yours. */
export async function again({ id, made }: Refused) {
  let job = made
  const [name, [year, entry]] = made as [string, [number, { id: string }]]
  if (name === 'save' || name === 'remove') {
    await pull()
    const book = (await look([`book:${year}`])).kept.get(`book:${year}`) as Book | undefined, there = book?.entries.find((e) => e.id === entry.id)
    if (name === 'save') job = ['save', [year, entry, there, ...made[1].slice(3)]]
    else if (there) job = ['remove', [year, there]]
    else return discard(id)
  }
  const s = await seal('queue', plain(job))
  await write(['queue', 'refused'], (t) => { t('queue').add(s); t('refused').delete(id) })
  await told()
  fresh.forEach((f) => f())
}

/* ---------- in place of the functions in api.ts ---------- */

const direct = (j: Job) => (api[j.call[0]] as (o: { data: unknown }) => Promise<unknown>)({ data: j.call[1] })
export const send = async (j: Job): Promise<unknown> => (APP && (await ready()) ? keep(j) : direct(j))
/** For the Refresh button. On the website the pages read the sheets themselves. */
export const refresh = async () => { if (APP && (await ready())) await pull() }

/** A change to the links needs an empty queue, because the changes in it are meant for the sheets as they were. */
const linking = async <T,>(work: () => Promise<T>) => {
  if (!(await ready())) return work()
  if ((await look([])).queue.length) throw new Error('back_up_first')
  const r = await work()
  await pull()
  return r
}
export const localApi = {
  ...api,
  getBook: async (o: { data: { year: number } }) => {
    if (!(await ready())) return api.getBook(o)
    const b = await part<Book>(`book:${o.data.year}`, () => api.getBook(o))
    fill(b.years)
    return b
  },
  getOwed: async () => ((await ready()) ? part<Owed[]>('owed', () => api.getOwed()) : api.getOwed()),
  getBills: async () => ((await ready()) ? part<Bill[]>('bills', () => api.getBills()) : api.getBills()),
  getStatements: async () => ((await ready()) ? part<Statement[]>('statements', () => api.getStatements()) : api.getStatements()),
  putYear: (o: { data: Pick<YearLink, 'year' | 'script'> & { secret?: string } }) => linking(() => api.putYear(o)),
  dropYear: (o: { data: { year: number } }) => linking(() => api.dropYear(o)),
}
