import { sameLogo, withLogos } from './logos'
import { same, wasOf, type Bill, type Book, type Card, type Entry, type ListChange, type Logo, type Owed, type OwedInput, type Statement } from './types'
import type { shapes } from '../api'

/* Every change that can be made to your records: what it asks the server to do, and what it does to the records on screen. */

export type Made = [name: string, args: unknown[]]
/** call is the function in api.ts and what it is given. owed, bills and statements change those lists, for jobs that affect them. */
export interface Job { call: [fn: keyof typeof shapes, data: unknown]; made?: Made; apply?: (b: Book) => Book; year?: number; owed?: (l: Owed[]) => Owed[]; bills?: (l: Bill[]) => Bill[]; statements?: (l: Statement[]) => Statement[] }

const all = {
  /** collect is what someone owes for it, or a list when it is split. null takes it off the list, and undefined leaves it as it is. */
  save: (year: number, entry: Entry, old?: Entry, collect?: OwedInput | OwedInput[] | null): Job => ({
    year, call: ['putEntry', { year, entry, was: old && wasOf(old), collect }],
    owed: collect === undefined ? undefined : (l) => (Array.isArray(collect) ? collect.reduce((all, c) => putIn(all, year, c), l.filter((c) => c.ex !== entry.id || c.got || collect.some((x) => x.id === c.id))) : collect ? putIn(l, year, collect) : l.filter((c) => c.ex !== entry.id || c.got)),
    apply: (b) => ({ ...b, entries: [...b.entries.filter((e) => e.id !== entry.id), entry] }),
  }),
  remove: (year: number, e: Entry): Job => ({
    year, call: ['dropEntry', { year, kind: e.k, id: e.id, was: wasOf(e) }],
    apply: (b) => ({ ...b, entries: b.entries.filter((x) => x.id !== e.id) }), owed: (l) => l.filter((c) => c.ex !== e.id || c.got),
  }),
  restore: (year: number, e: Entry): Job => ({
    year, call: ['restoreEntry', { year, id: e.id }],
    apply: (b) => ({ ...b, entries: [...b.entries.filter((x) => x.id !== e.id), e] }), owed: (l) => l,
  }),
  owe: (year: number, item: OwedInput): Job => ({ year, call: ['putOwed', { year, item }], owed: (l) => putIn(l, year, item) }),
  dropOwed: (c: Owed): Job => ({ year: c.year, call: ['dropOwed', { year: c.year, id: c.id }], owed: (l) => l.filter((x) => x.id !== c.id) }),
  receive: (c: Owed, year: number, income: Entry, got: string): Job => ({
    year, call: ['receiveOwed', { year: c.year, id: c.id, incomeYear: year, income }],
    apply: (b) => ({ ...b, entries: [...b.entries.filter((x) => x.id !== income.id), income] }),
    owed: (l) => l.map((x) => (x.id === c.id ? { ...x, got, inc: income.id } : x)),
  }),
  /** The income goes to the trash, and the money is to be collected again. */
  unreceive: (c: Owed, year: number, inc: string): Job => ({
    year, call: ['unreceiveOwed', { year: c.year, id: c.id, incomeYear: year, inc }],
    apply: (b) => ({ ...b, entries: b.entries.filter((x) => x.id !== inc) }),
    owed: (l) => l.map((x) => (x.id === c.id ? { ...x, got: '', inc: '', turn: x.turn + 1 } : x)),
  }),
  bill: (b: Bill): Job => { const { year, ...item } = b; return { year, call: ['putBill', { year, item }], bills: (l) => [...l.filter((x) => x.id !== b.id), b] } },
  dropBill: (b: Bill): Job => ({ year: b.year, call: ['dropBill', { year: b.year, id: b.id }], bills: (l) => l.filter((x) => x.id !== b.id) }),
  /** One for the same card and bill date is replaced. */
  statement: (s: Statement): Job => { const { year, ...item } = s; return { year, call: ['putStatement', { year, item }], statements: (l) => [...l.filter((x) => x.id !== s.id && !(x.year === year && x.card === s.card && x.made === s.made)), s] } },
  dropStatement: (s: Statement): Job => ({ year: s.year, call: ['dropStatement', { year: s.year, id: s.id }], statements: (l) => l.filter((x) => x.id !== s.id) }),
  budget: (year: number, month: number, amount: number): Job => ({
    year, call: ['putBudget', { year, month, amount }],
    apply: (b) => ({ ...b, budgets: b.budgets.map((x, i) => (i === month - 1 ? amount : x)) }),
  }),
  logo: (l: Logo, old?: string): Job => ({
    call: ['putLogo', { ...l, old }],
    apply: (b) => ({ ...b, logos: withLogos([...b.logos.filter((x) => !sameLogo(x, l) && !(old && sameLogo(x, { name: old, card: l.card }))), l], b.cards) }),
  }),
  /** A bank goes back to initials, and a single card to its bank's logo. */
  dropLogo: (l: Logo): Job => ({
    call: ['dropLogo', { name: l.name, card: l.card }],
    apply: (b) => ({ ...b, logos: withLogos(b.logos.filter((x) => !sameLogo(x, l)), b.cards) }),
  }),
  list: (c: ListChange): Job => ({ call: ['putList', c], apply: (b) => changeBook(b, c) }),
}

/** Every job remembers how it was made, so the installed app can keep it and make it again later. */
export const jobs = Object.fromEntries(Object.entries(all).map(([name, make]) => [name, (...args: unknown[]) => ({ ...(make as (...a: unknown[]) => Job)(...args), made: [name, args] })])) as unknown as typeof all
/** Makes a job again from what was kept of it. */
export const remake = ([name, args]: Made): Job => (jobs as unknown as Record<string, (...a: unknown[]) => Job>)[name](...args)

const putIn = (l: Owed[], year: number, c: OwedInput): Owed[] => { const old = l.find((x) => x.id === c.id); return [...l.filter((x) => x !== old), { turn: old?.turn ?? 0, got: '', inc: '', ...c, year }] }

function changeBook(b: Book, c: ListChange): Book {
  const card = c.kind === 'card'
  const items: Card[] = card ? [...b.cards] : b.tags.map((name) => ({ name, type: '' }))
  const at = (name: string) => items.findIndex((x) => same(x.name, name))
  // The list can have changed elsewhere since the installed app kept this change.
  if (c.op === 'remove') { if (at(c.name) >= 0) items.splice(at(c.name), 1) }
  else if (c.old ? at(c.old) >= 0 : at(c.name) < 0) {
    const item: Card = { name: c.name, type: c.type ?? '', bill: c.bill, due: c.due, max: c.max }
    if (c.old) items[at(c.old)] = item
    else items.splice(c.pos ?? items.length, 0, item)
  }
  const old = c.op === 'save' ? c.old : undefined
  // A card's own logo follows its new name.
  const logos = card && old && !same(old, c.name) ? b.logos.filter((l) => !sameLogo(l, { name: c.name, card: true })).map((l) => (sameLogo(l, { name: old, card: true }) ? { ...l, name: c.name } : l)) : b.logos
  return {
    ...b, ...(card ? { cards: items, logos: withLogos(logos, items) } : { tags: items.map((x) => x.name) }),
    entries: !old ? b.entries : b.entries.map((e) => (card ? (e.card && same(e.card, old) ? { ...e, card: c.name } : e) : same(e.tag, old) ? { ...e, tag: c.name } : e)),
  }
}
