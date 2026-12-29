import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { agentLog, createToken, listTokens, removeToken } from './server/agents.server'
import { listKeys, readSession, registrationOn, removeKey, renameKey } from './server/auth.server'
import { Known } from './server/sheet.server'
import * as store from './server/store.server'
import { pushAll, type Change, type Op } from './server/push.server'
import { boxKey, removeSecret, secretSaved } from './server/secrets.server'
import { KEY, MAX_PAGES, saveKey } from './server/ai.server'
import { readEmis } from './server/emi.server'
import { readPages } from './server/statement.server'
import { MAX_SVG } from './lib/logos'
import { BILL_KINDS, EMOTIONS, EVERY_MAX, LINE_KINDS, TYPES, type BillInput, type Cost, type Entry, type Kind, type ListChange, type Logo, type OwedInput, type StatementInput, type Was } from './lib/types'

/* Input is checked here for shape, and again by the Apps Script for meaning (dates, known cards and tags). */
const bad = (): never => { throw new Error('bad_request') }
const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : bad())
const int = (v: unknown, min: number, max: number) => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : bad())
const amount = (v: unknown) => (typeof v === 'number' && v >= 0 && v <= 1e10 ? Math.round(v * 100) / 100 : bad())
const str = (v: unknown, max: number, empty = false) => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim() : bad()
  return (s || empty) && s.length <= max ? s : bad()
}
const year = (v: unknown) => int(v, 2000, 2100)
const id = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(v) ? v : bad())
const was = (v: unknown): Was => { const w = obj(v); return { m: int(w.m, 1, 12), n: str(w.n, 2000, true), d: typeof w.d === 'number' ? w.d : bad(), a: typeof w.a === 'number' ? w.a : bad() } }
const entry = (v: unknown): Entry => {
  const e = obj(v)
  const k: Kind = e.k === 'ex' || e.k === 'inc' ? e.k : bad()
  const base = { id: id(e.id), k, m: int(e.m, 1, 12), d: int(e.d, 1, 31), n: str(e.n, 200), a: amount(e.a), tag: str(e.tag, 60) }
  if (k === 'inc') return { ...base, note: str(e.note ?? '', 500, true) }
  return { ...base, card: str(e.card, 60), type: TYPES.includes(e.type as string) ? (e.type as string) : bad(), emo: EMOTIONS.find((x) => x === e.emo) ?? bad() }
}
const match = (v: unknown, r: RegExp) => (typeof v === 'string' && r.test(v) ? v : bad())
const owed = (v: unknown): OwedInput => {
  const c = obj(v)
  return { id: match(c.id, /^[A-Za-z0-9_-]{8,40}$/), tag: str(c.tag, 60), a: amount(c.a), n: str(c.n, 200), on: match(c.on, /^\d{4}-\d{2}-\d{2}$/), paid: str(c.paid, 130, true), due: match(c.due, /^\d{4}-\d{2}$/), ex: c.ex ? id(c.ex) : '' }
}
const cost = (v: unknown, times: number): Cost => {
  const c = obj(v), list = (l: unknown) => (Array.isArray(l) && l.length === times ? l.map(amount) : bad()), part = (x: unknown) => (typeof x === 'number' && x >= 0 && x <= 100 ? Math.round(x * 10000) / 10000 : bad())
  return { loan: amount(c.loan), rate: part(c.rate), gst: part(c.gst), fee: amount(c.fee), pays: list(c.pays), interest: list(c.interest) }
}
const bill = (v: unknown): BillInput => {
  const b = obj(v)
  return { id: match(b.id, /^[A-Za-z0-9_-]{8,40}$/), kind: BILL_KINDS.find((x) => x === b.kind) ?? bad(), n: str(b.n, 200), a: amount(b.a), start: match(b.start, /^\d{4}-\d{2}-\d{2}$/), every: int(b.every, 1, EVERY_MAX), times: int(b.times, 0, 600), card: b.card === true, via: str(b.via ?? '', 60, true), tag: str(b.tag ?? '', 40, true), ...(b.cost ? { cost: cost(b.cost, int(b.times, 0, 600)) } : {}) }
}
const signed = (v: unknown) => (typeof v === 'number' && Math.abs(v) <= 1e10 ? Math.round(v * 100) / 100 : bad())
const day = (v: unknown) => match(v, /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
const statement = (v: unknown): StatementInput => {
  const s = obj(v), lines = Array.isArray(s.lines) && s.lines.length <= 1000 ? s.lines : bad()
  return {
    id: match(s.id, /^[A-Za-z0-9_-]{8,40}$/), card: str(s.card, 60), made: day(s.made), due: day(s.due), from: day(s.from), to: day(s.to), total: signed(s.total),
    minimum: s.minimum === null ? null : signed(s.minimum), before: s.before === null ? null : signed(s.before),
    lines: lines.map((l) => { const x = obj(l); return { day: day(x.day), n: str(x.n, 200), a: signed(x.a), kind: LINE_KINDS.find((k) => k === x.kind) ?? bad() } }),
  }
}
/** Page pictures made in the browser, after everything under a black box was removed. */
const pictures = (v: unknown) => (Array.isArray(v) && v.length > 0 && v.length <= MAX_PAGES && v.every((p) => typeof p === 'string' && p.length < 6e6 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p)) ? (v as string[]) : bad())
const change = (v: unknown): ListChange => {
  const c = obj(v)
  const kind = c.kind === 'card' || c.kind === 'tag' ? c.kind : bad()
  if (c.op === 'remove') return { op: 'remove', kind, name: str(c.name, 60) }
  if (c.op !== 'save') bad()
  const type = kind === 'card' ? (c.type === '' || TYPES.includes(c.type as string) ? (c.type as string) : bad()) : ''
  return { op: 'save', kind, name: str(c.name, 60), type, bill: c.bill === undefined ? undefined : int(c.bill, 0, 31), due: c.due === undefined ? undefined : int(c.due, 0, 31), max: c.max === undefined ? undefined : amount(c.max), old: c.old === undefined ? undefined : str(c.old, 60), pos: c.pos === undefined ? undefined : int(c.pos, 0, 300) }
}

const logo = (v: unknown) => { const l = obj(v); return { name: str(l.name, 60), svg: typeof l.svg === 'string' && l.svg.length <= MAX_SVG ? l.svg : bad(), own: l.own === true, card: l.card === true, old: l.old === undefined ? '' : str(l.old, 60) } }

/** What each change may contain. A backup from the installed app is checked with the same rules. */
export const shapes = {
  putEntry: (v: { year: number; entry: Entry; was?: Was; collect?: OwedInput | OwedInput[] | null }) => ({ year: year(v?.year), entry: entry(v.entry), was: v.was ? was(v.was) : undefined, collect: Array.isArray(v.collect) ? (v.collect.length && v.collect.length <= 20 ? v.collect.map(owed) : bad()) : v.collect ? owed(v.collect) : v.collect === null ? null : undefined }),
  dropEntry: (v: { year: number; kind: string; id: string; was: Was }) => ({ year: year(v?.year), kind: v.kind === 'inc' ? 'inc' : 'ex', id: id(v.id), was: was(v.was) }),
  restoreEntry: (v: { year: number; id: string }) => ({ year: year(v?.year), id: id(v.id) }),
  putOwed: (v: { year: number; item: OwedInput }) => ({ year: year(v?.year), item: owed(v.item) }),
  dropOwed: (v: { year: number; id: string }) => ({ year: year(v?.year), id: id(v.id) }),
  receiveOwed: (v: { year: number; id: string; incomeYear: number; income: Entry }) => { const income = entry(v?.income); return { year: year(v.year), id: id(v.id), incomeYear: year(v.incomeYear), income: income.k === 'inc' ? income : bad() } },
  unreceiveOwed: (v: { year: number; id: string; incomeYear: number; inc: string }) => ({ year: year(v?.year), id: id(v.id), incomeYear: year(v.incomeYear), inc: id(v.inc) }),
  putBill: (v: { year: number; item: BillInput }) => ({ year: year(v?.year), item: bill(v.item) }),
  dropBill: (v: { year: number; id: string }) => ({ year: year(v?.year), id: id(v.id) }),
  putStatement: (v: { year: number; item: StatementInput }) => ({ year: year(v?.year), item: statement(v.item) }),
  dropStatement: (v: { year: number; id: string }) => ({ year: year(v?.year), id: id(v.id) }),
  putBudget: (v: { year: number; month: number; amount: number }) => ({ year: year(v?.year), month: int(v.month, 1, 12), amount: amount(v.amount) }),
  putList: change,
  putLogo: (v: Logo & { old?: string }) => logo(v),
  dropLogo: (v: { name: string; card?: boolean }) => ({ name: str(v?.name, 60), card: v?.card === true }),
}

/** Only known error codes leave the server. */
async function guard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (err) {
    if (err instanceof Known) throw new Error(err.message)
    console.error(import.meta.env.DEV || !(err instanceof Error) ? err : err.name) // online only the kind of error, since a message could quote a record
    throw new Error('server_error')
  }
}

/** Who made a change, for the sheet's History tab. */
const me = async () => `Website (${(await readSession(getRequest()))!.keyName})`

export const getBook = createServerFn({ method: 'GET' })
  .validator((v: { year: number }) => ({ year: year(v?.year) }))
  .handler(({ data }) => guard(() => store.readBook(data.year)))

export const putEntry = createServerFn({ method: 'POST' })
  .validator(shapes.putEntry)
  .handler(({ data }) => guard(async () => { await store.saveEntry(data.year, data.entry, data.was, await me(), data.collect) }))

export const dropEntry = createServerFn({ method: 'POST' })
  .validator(shapes.dropEntry)
  .handler(({ data }) => guard(async () => { await store.removeEntry(data.year, data.kind, data.id, data.was, await me()) }))

export const restoreEntry = createServerFn({ method: 'POST' })
  .validator(shapes.restoreEntry)
  .handler(({ data }) => guard(async () => { await store.restoreEntry(data.year, data.id, await me()) }))

export const getOwed = createServerFn({ method: 'GET' }).handler(() => guard(store.readOwed))
export const putOwed = createServerFn({ method: 'POST' })
  .validator(shapes.putOwed)
  .handler(({ data }) => guard(async () => { await store.saveOwed(data.year, data.item, await me()) }))
export const dropOwed = createServerFn({ method: 'POST' })
  .validator(shapes.dropOwed)
  .handler(({ data }) => guard(async () => { await store.dropOwed(data.year, data.id, await me()) }))
/** The money came in: it becomes income, and is ticked off. */
export const receiveOwed = createServerFn({ method: 'POST' })
  .validator(shapes.receiveOwed)
  .handler(({ data }) => guard(async () => { await store.receive(data.year, data.id, data.incomeYear, data.income, await me()) }))
export const unreceiveOwed = createServerFn({ method: 'POST' })
  .validator(shapes.unreceiveOwed)
  .handler(({ data }) => guard(async () => { await store.unreceive(data.year, data.id, data.incomeYear, data.inc, await me()) }))

export const getBills = createServerFn({ method: 'GET' }).handler(() => guard(store.readBills))
export const putBill = createServerFn({ method: 'POST' })
  .validator(shapes.putBill)
  .handler(({ data }) => guard(async () => { await store.saveBill(data.year, data.item, await me()) }))
export const dropBill = createServerFn({ method: 'POST' })
  .validator(shapes.dropBill)
  .handler(({ data }) => guard(async () => { await store.dropBill(data.year, data.id, await me()) }))

export const getStatements = createServerFn({ method: 'GET' }).handler(() => guard(store.readStatements))
/** Sends the pages to the AI and returns what it read. Nothing is saved. */
export const readStatement = createServerFn({ method: 'POST' })
  .validator((v: { pages: string[] }) => ({ pages: pictures(v?.pages) }))
  .handler(({ data }) => guard(() => readPages(data.pages)))
/** The same for a PDF about EMIs. */
export const readEmiPdf = createServerFn({ method: 'POST' })
  .validator((v: { pages: string[] }) => ({ pages: pictures(v?.pages) }))
  .handler(({ data }) => guard(() => readEmis(data.pages)))
export const putStatement = createServerFn({ method: 'POST' })
  .validator(shapes.putStatement)
  .handler(({ data }) => guard(async () => { await store.saveStatement(data.year, data.item, await me()) }))
export const dropStatement = createServerFn({ method: 'POST' })
  .validator(shapes.dropStatement)
  .handler(({ data }) => guard(async () => { await store.dropStatement(data.year, data.id, await me()) }))

/** Changes the installed app kept on its device, oldest first. A change that is not in order is refused by itself, so it cannot hold up the rest. */
export const pushChanges = createServerFn({ method: 'POST' })
  .validator((v: { device: string; ops: { seq: number; fn: Change; data: unknown }[] }) => ({
    device: match(v?.device, /^[A-Za-z0-9_-]{16,40}$/),
    ops: (Array.isArray(v.ops) && v.ops.length > 0 && v.ops.length <= 100 ? v.ops : bad()).map((o): Op => {
      const seq = int(obj(o).seq, 1, 1e12)
      if (!Object.hasOwn(shapes, o.fn)) return { seq, fn: o.fn, wrong: true }
      try { return { seq, fn: o.fn, data: (shapes[o.fn] as (v: unknown) => unknown)(o.data) } } catch { return { seq, fn: o.fn, wrong: true } }
    }),
  }))
  .handler(({ data }) => guard(async () => pushAll(data.device, data.ops, (await me()).replace('Website', 'App'))))
/** Opens what the installed app keeps on its device. It is given only to a signed-in page, which never saves it. */
export const getBoxKey = createServerFn({ method: 'GET' }).handler(() => guard(async () => ({ key: await boxKey() })))

/** Only when it was saved. No function returns the key itself. */
export const getAiKey = createServerFn({ method: 'GET' }).handler(() => guard(async () => ({ saved: await secretSaved(KEY) })))
export const putAiKey = createServerFn({ method: 'POST' })
  .validator((v: { key: string }) => ({ key: match(v?.key, /^sk-or-[\w-]{20,200}$/) }))
  .handler(({ data }) => guard(() => saveKey(data.key)))
export const dropAiKey = createServerFn({ method: 'POST' }).handler(() => guard(async () => { await removeSecret(KEY) }))

export const putBudget = createServerFn({ method: 'POST' })
  .validator(shapes.putBudget)
  .handler(({ data }) => guard(async () => { await store.setBudget(data.year, data.month, data.amount, await me()) }))

export const putList = createServerFn({ method: 'POST' })
  .validator(shapes.putList)
  .handler(({ data }) => guard(async () => store.changeList(data, await me())))

export const putLogo = createServerFn({ method: 'POST' })
  .validator(shapes.putLogo)
  .handler(({ data }) => guard(async () => { await store.saveLogo(data) }))
export const dropLogo = createServerFn({ method: 'POST' })
  .validator(shapes.dropLogo)
  .handler(({ data }) => guard(async () => { await store.removeLogo(data) }))

/** The links only. No function returns a year's API secret. */
export const getYears = createServerFn({ method: 'GET' }).handler(() => guard(store.readYears))
/** Asks each year's script for its version. */
export const getScripts = createServerFn({ method: 'GET' }).handler(() => guard(store.readScripts))
export const putYear = createServerFn({ method: 'POST' })
  .validator((v: { year: number; script: string; secret?: string }) => ({ year: year(v?.year), script: str(v.script, 500), secret: v.secret === undefined ? undefined : match(v.secret, /^[\x21-\x7e]{32,200}$/) }))
  .handler(({ data }) => guard(async () => store.saveYear(data, await me())))
export const dropYear = createServerFn({ method: 'POST' })
  .validator((v: { year: number }) => ({ year: year(v?.year) }))
  .handler(({ data }) => guard(() => store.removeYear(data.year)))

export const getActivity = createServerFn({ method: 'GET' })
  .validator((v: { year: number }) => ({ year: year(v?.year) }))
  .handler(({ data }) => guard(() => store.readActivity(data.year)))

export const getAgentLog = createServerFn({ method: 'GET' }).handler(() => guard(agentLog))
export const getTokens = createServerFn({ method: 'GET' }).handler(() => guard(listTokens))
export const addToken = createServerFn({ method: 'POST' })
  .validator((v: { name: string; access: string }) => ({ name: str(v?.name, 40), access: v.access === 'write' ? ('write' as const) : ('read' as const) }))
  .handler(({ data }) => guard(() => createToken(data.name, data.access)))
export const dropToken = createServerFn({ method: 'POST' })
  .validator((v: { id: string }) => ({ id: str(v?.id, 40) }))
  .handler(({ data }) => guard(() => removeToken(data.id)))

/** links holds extra rows for Settings. It is empty unless the owner has switched something on in Cloudflare. */
export const getKeys = createServerFn({ method: 'GET' }).handler(() =>
  guard(async () => {
    const session = await readSession(getRequest())
    return { keys: await listKeys(session!.keyId), links: registrationOn() ? [{ href: '/setup', label: 'Add a key' }] : [] }
  }))

export const putKey = createServerFn({ method: 'POST' })
  .validator((v: { id: string; name: string }) => ({ id: str(v?.id, 1400), name: str(v.name, 60) }))
  .handler(({ data }) => guard(async () => { await renameKey(data.id, data.name) }))

export const dropKey = createServerFn({ method: 'POST' })
  .validator((v: { id: string }) => ({ id: str(v?.id, 1400) }))
  .handler(({ data }) => guard(async () => { if (!(await removeKey(data.id))) throw new Known('last_one') }))
