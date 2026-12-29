import type { Entry, ListChange, Logo, OwedInput, Was } from '../lib/types'
import type { shapes } from '../api'
import { Known, sheet } from './sheet.server'
import * as store from './store.server'

/* Backups from the installed app. They pass through here on their way to the sheets, and nothing in them is saved or logged. */

export type Change = keyof typeof shapes
/** wrong is set for a change that is not in order. */
export type Op = { seq: number; fn: Change; data?: any; wrong?: boolean }
export interface Pushed { results: { seq: number; error: string }[]; /** Why the rest could not be sent. It can be sent again. */ error?: string }

/** Changes to one year's sheet, which its script takes many at a time. The others touch two sheets, or lists that this website keeps. */
const STEPS: Partial<Record<Change, (d: any) => [action: string, data: object]>> = {
  putEntry: (d: { entry: Entry; was?: Was; collect?: OwedInput | OwedInput[] | null }) => [d.was ? 'update' : 'add', { entry: d.entry, was: d.was, collect: d.collect }],
  dropEntry: (d) => ['remove', { kind: d.kind, id: d.id, was: d.was }],
  restoreEntry: (d) => ['restore', { id: d.id }],
  putOwed: (d) => ['saveCollect', { item: d.item }],
  dropOwed: (d) => ['dropCollect', { id: d.id }],
  putBill: (d) => ['saveBill', { item: d.item }],
  dropBill: (d) => ['dropBill', { id: d.id }],
  putStatement: (d) => ['saveStatement', { item: d.item }],
  dropStatement: (d) => ['dropStatement', { id: d.id }],
  putBudget: (d) => ['setBudget', { month: d.month, amount: d.amount }],
}
/** These may pass, so the change stays on the device and is sent again. Any other error is about the change itself. */
const LATER = new Set(['no_answer', 'busy', 'not_allowed', 'not_connected', 'no_secret', 'sheet_locked', 'no_encryption', 'old_script'])

/** Handles the first changes that can go together, and says what became of each. The app sends the rest again until none is left. */
export async function pushAll(device: string, ops: Op[], by: string): Promise<Pushed> {
  const first = ops[0]
  if (first.wrong) return { results: [{ seq: first.seq, error: 'bad_request' }] }
  if (!STEPS[first.fn]) {
    // One in each request, so a lost answer can only repeat this one, and each can be repeated safely.
    try {
      await alone(first, by)
      return { results: [{ seq: first.seq, error: '' }] }
    } catch (err) {
      if (!(err instanceof Known)) throw err
      return LATER.has(err.message) ? { results: [], error: err.message } : { results: [{ seq: first.seq, error: err.message }] }
    }
  }
  const stop = ops.findIndex((o) => o.wrong || !STEPS[o.fn]), run = stop < 0 ? ops : ops.slice(0, stop), years = new Map<number, Op[]>()
  for (const o of run) years.set(o.data.year, [...(years.get(o.data.year) ?? []), o])
  let error: string | undefined
  const results = await Promise.all([...years].map(async ([year, list]) => {
    try {
      return await sheet<Pushed['results']>('batch', { year, device, ops: list.map((o) => { const [action, data] = STEPS[o.fn]!(o.data); return { seq: o.seq, action, data } }) }, by)
    } catch (err) {
      if (!(err instanceof Known)) throw err
      if (err.message === 'bad_year') return list.map((o) => ({ seq: o.seq, error: 'bad_year' }))
      // A script before version 15 does not know backups.
      error = err.message === 'bad_request' ? 'old_script' : err.message
      return []
    }
  }))
  return { results: results.flat().sort((a, b) => a.seq - b.seq), error }
}

async function alone({ fn, data: d }: Op, by: string): Promise<unknown> {
  if (fn === 'receiveOwed') return store.receive(d.year, d.id, d.incomeYear, d.income, by)
  if (fn === 'unreceiveOwed') return store.unreceive(d.year, d.id, d.incomeYear, d.inc, by)
  if (fn === 'putLogo') return store.saveLogo(d as Logo & { old?: string })
  if (fn === 'dropLogo') return store.removeLogo(d)
  const c = d as ListChange
  return store.changeList(c, by).catch(async (err) => {
    // Already so, because the answer was lost last time or it was added somewhere else too.
    if (err instanceof Known && (err.message === 'duplicate' || err.message === 'changed') && (await store.hasItem(c))) return
    throw err
  })
}
