import { daysIn, sum } from './format'
import type { Book, Card, Entry, Statement } from './types'

const pad = (n: number) => String(n).padStart(2, '0')
/** One day of a month, counted in months since year 0. The 31st is the last day of a shorter month. */
const dayIn = (at: number, day: number) => { const y = Math.floor(at / 12), m = (at % 12) + 1; return `${y}-${pad(m)}-${pad(Math.min(day, daysIn(y, m)))}` }
const after = (day: string) => { const d = new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8)) + 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }

export const CREDIT = 'Credit card'
export type Dated = Card & { bill: number; due: number }
export const hasDates = (c: Card): c is Dated => c.type === CREDIT && !!c.bill && !!c.due

/** The bill made in one month: it covers the day after the last bill up to and including the bill day. A due day that is not later in the month falls in the next one. */
const billOf = (c: Dated, at: number) => ({ from: after(dayIn(at - 1, c.bill)), to: dayIn(at, c.bill), due: dayIn(c.due > c.bill ? at : at + 1, c.due) })
const monthAt = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1
/** The bill that something bought on this day goes on. */
export const billFor = (c: Dated, day: string) => { const at = monthAt(day), b = billOf(c, at); return day <= b.to ? b : billOf(c, at + 1) }
/** The next bill that has to be paid on this day or later. */
function nextDue(c: Dated, day: string) {
  let at = monthAt(day) - 2
  while (billOf(c, at).due < day) at++
  return billOf(c, at)
}

/** Paying a card's bill, such as "Axis cc bill" or "Axis Bill CC". It is not something bought with the card. */
export const isPayment = (e: Pick<Entry, 'n'>) => /\b(cc|credit card|card) bill\b|\bbill (cc|credit card)\b/i.test(e.n)
/** The card that a text is about: the one with the most words of its name in it, if only one has. */
export function named<C extends Card>(cards: C[], name: string): C | undefined {
  const said = name.toLowerCase(), score = cards.map((c) => c.name.toLowerCase().split(/\s+/).filter((w) => w.length > 2 && said.includes(w)).length), top = Math.max(0, ...score)
  return top && score.filter((s) => s === top).length === 1 ? cards[score.indexOf(top)] : undefined
}

/** The ID of a payment that is for one thing bought with the card, so the two stay together when either is renamed. */
export const forId = (bought: string) => `${bought}-for-${crypto.randomUUID().slice(0, 8)}`
/** The ID of what a payment is for, or nothing when it is for the next bill. */
export const boughtOf = (id = '') => /^(.+)-for-[0-9a-f]{8}$/.exec(id)?.[1]
/** A linked ID has to fit in 64 characters, which leaves out what already has the ID of an EMI's month in it. */
export const canLink = (e: Entry) => /^[\w-]{8,40}$/.test(e.id) && !boughtOf(e.id)

export interface Bought { day: string; e: Entry }
/** An EMI or a recurring payment on a card that is still to come. id is the payment's. */
export interface Planned { card: string; day: string; n: string; a: number; id: string; emi: boolean }
/** An EMI of a card that was paid from an account or by UPI. due is the day the card would have been charged. */
export interface Apart { card: string; due: string; paid: Bought }
/** soon is what the payments still to come add. left has it already, and spent does not. */
export interface CardBill { card: Dated; from: string; to: string; due: string; bought: Bought[]; paid: Bought[]; planned: Planned[]; spent: number; soon: number; left: number; /** The bank's own statement for this bill, once its PDF was read. */ statement?: Statement }
const away = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b))
/** Every bill of every card with dates. A payment is taken off the bill that has what it is for, or else the next one that is due. Where there is a statement, its total and due date count instead. apart is the EMI payments that did not go through the card, which are taken off the statement that has that EMI on it, and emiPaid the IDs of every payment for an EMI, as one from an account pays nothing else on the card. */
export function cardBills(cards: Card[], books: Book[], statements: Statement[] = [], planned: Planned[] = [], apart: Apart[] = [], emiPaid = new Set<string>()): CardBill[] {
  const dated = cards.filter(hasDates), all = new Map<string, CardBill>()
  const at = (card: Dated, b: ReturnType<typeof billOf>) => { const k = `${card.name}|${b.to}`, old = all.get(k) ?? { card, ...b, bought: [], paid: [], planned: [], spent: 0, soon: 0, left: 0 }; all.set(k, old); return old }
  const things = new Map(books.flatMap((b) => b.entries.filter((e) => e.k === 'ex' && e.type === CREDIT && canLink(e)).map((e) => [e.id, { day: `${b.year}-${pad(e.m)}-${pad(e.d)}`, card: e.card }] as const)))
  for (const book of books) {
    for (const e of book.entries) {
      if (e.k !== 'ex') continue
      const day = `${book.year}-${pad(e.m)}-${pad(e.d)}`, own = e.type === CREDIT ? dated.find((c) => c.name === e.card) : undefined
      const thing = things.get(boughtOf(e.id) ?? ''), its = thing && dated.find((c) => c.name === thing.card)
      if (its) at(its, billFor(its, thing.day)).paid.push({ day, e })
      else if (isPayment(e) && e.type !== CREDIT && emiPaid.has(e.id)) continue
      else if (isPayment(e)) { const c = own ?? (e.type === CREDIT ? undefined : named(dated, e.n)); if (c) at(c, nextDue(c, day)).paid.push({ day, e }) }
      else if (own) at(own, billFor(own, day)).bought.push({ day, e })
    }
  }
  for (const p of planned) { const c = dated.find((x) => x.name === p.card); if (c) at(c, billFor(c, p.day)).planned.push(p) }
  for (const s of statements) {
    const c = dated.find((x) => x.name === s.card)
    if (!c) continue
    // The bank can be a day or two off, so it is the bill that closes nearest to the statement's date.
    const b = at(c, [-1, 0, 1].map((i) => billOf(c, monthAt(s.made) + i)).sort((x, y) => away(x.to, s.made) - away(y.to, s.made))[0])
    if (!b.statement || b.statement.made < s.made) b.statement = s
  }
  // Without a statement such an EMI is not on the bill in the first place.
  for (const x of apart) [...all.values()].find((b) => b.card.name === x.card && b.statement && b.statement.from <= x.due && b.statement.to >= x.due)?.paid.push(x.paid)
  return [...all.values()].filter((b) => b.bought.length || b.planned.length || b.statement).map((b) => {
    const spent = sum(b.bought.map((x) => x.e)), newest = (x: Bought, y: Bought) => y.day.localeCompare(x.day)
    // The bank has already taken off what was paid before it made the statement.
    const s = b.statement, open = s ? s.total - sum(b.paid.filter((x) => x.day > s.made).map((x) => x.e)) : spent - sum(b.paid.map((x) => x.e))
    // The bank's total has that month's EMIs and recurring payments in it.
    const soon = s ? [] : b.planned, more = soon.reduce((t, p) => t + p.a, 0)
    return { ...b, planned: soon, soon: more, due: s?.due ?? b.due, bought: b.bought.sort(newest), paid: b.paid.sort(newest), spent, left: Math.round((Math.max(0, open) + more) * 100) / 100 }
  }).sort((a, b) => a.due.localeCompare(b.due) || b.left - a.left)
}

/** The card that an expense pays the bill of, going by its card or its name. */
export const cardPaid = (cards: Card[], e: Pick<Entry, 'n' | 'type' | 'card'>) => { const l = cards.filter(hasDates); return !isPayment(e) ? undefined : e.type === CREDIT ? l.find((c) => c.name === e.card) : named(l, e.n) }
/** The day the next bill of a card is due. */
export const nextBill = (c: Dated, day: string) => nextDue(c, day).due

/** Using more than this part of a limit is worth a warning. */
export const SAFE = 0.3
/** What is on a card now: every bill, made or not, that is still to be paid. Older bills count as paid, and payments still to come are not on it yet. */
export const usedOf = (made: CardBill[], card: string, today: string) => made.reduce((t, b) => t + (b.card.name === card && b.due >= today ? b.left - b.soon : 0), 0)
