import { addMonths, dayOf, isSalary, turnIn } from './bills'
import { billFor, CREDIT, hasDates, named, type Apart, type Planned } from './cards'
import { same, type Bill, type Book, type Card, type Cost, type EmiRead, type Entry } from './types'

/** The tag an EMI's payments get among your expenses. */
export const EMI_TAG = 'EMI'
export const isEmi = (b: Bill) => b.kind === 'EMI'
const pad = (n: number) => String(n).padStart(2, '0')
const cents = (n: number) => Math.round(n * 100) / 100

const sum = (l: number[]) => cents(l.reduce((t, x) => t + x, 0))
/** What one month is likely to cost: the instalment with GST on its interest. A card also charges the processing fee with the first. */
export const usual = (b: Bill, i: number) => { const c = b.cost, p = c?.pays[i]; return c && p !== undefined ? cents(p + (c.interest[i] * c.gst) / 100 + (b.card && !i ? withGst(c) : 0)) : b.a }
/** The interest in one month's payment and the GST on it, or undefined when the EMI has none saved. */
export const partsOf = (b: Bill, i: number) => { const c = b.cost, x = c?.interest[i]; return c && x !== undefined ? { loan: cents(c.pays[i] - x), interest: x, gst: cents((x * c.gst) / 100), fee: b.card && !i ? withGst(c) : 0 } : undefined }
const withGst = (c: Cost) => cents(c.fee * (1 + c.gst / 100))
/** The whole of it. extra is everything on top of the loan. */
export function costOf(c: Cost) {
  const interest = sum(c.interest), gst = sum(c.interest.map((x) => cents((x * c.gst) / 100))), fee = withGst(c), all = cents(sum(c.pays) + gst + fee)
  return { interest, gst, fee, all, extra: cents(all - c.loan) }
}
/** The interest in percent a month, going by the loan, the instalment and the number of months. */
export function rateOf(loan: number, a: number, n: number) {
  if (a * n <= loan) return 0
  let low = 0, high = 1
  for (let i = 0; i < 60; i++) { const r = (low + high) / 2; if ((loan * r) / (1 - (1 + r) ** -n) > a) high = r; else low = r }
  return Math.round(low * 1e6) / 1e4
}
/** Splits every instalment into loan and interest, or null when the figures can not belong together. The last one pays what is left. */
export function scheduleOf(loan: number, rate: number, a: number, n: number) {
  const pays: number[] = [], interest: number[] = []
  let open = loan
  for (let i = 0; i < n; i++) {
    const part = cents((open * rate) / 100), pay = i === n - 1 ? cents(open + part) : a
    if (pay < part) return null
    pays.push(pay)
    interest.push(part)
    open = cents(open - pay + part)
  }
  return pays[n - 1] > 0 && Math.abs(pays[n - 1] - a) <= Math.max(a * 0.25, n) ? { pays, interest } : null
}

/** One month of an EMI. a is what was paid, or else the usual amount. */
export interface Turn { month: string; day: string; a: number; paid: { day: string; e: Entry }[] }
/** turns is every month of it. next is the first one from this month on that is not among your expenses, and left how many of those there are. What was due before this month counts as paid. */
export interface Emi { b: Bill; turns: Turn[]; next?: Turn; left: number; owing: number; ends: string }

/** The ID of the expense that pays one month, so the two stay together when either is renamed. */
export const payId = (b: Bill, month: string) => `${b.id}-${month.replace('-', '')}-${crypto.randomUUID().slice(0, 8)}`
const monthPaid = (b: Bill, id: string) => { const m = id.startsWith(b.id + '-') ? /^(\d{4})(\d{2})-/.exec(id.slice(b.id.length + 1)) : null; return m ? `${m[1]}-${m[2]}` : '' }

/** Every EMI with its payments. An expense typed by hand counts too, when it has the EMI tag and the EMI's name, and is in the month it was due. */
export function emisOf(bills: Bill[], books: Book[], today: string): Emi[] {
  const list = bills.filter(isEmi), here = today.slice(0, 7), paid = new Map<string, Turn['paid']>()
  for (const book of books) {
    for (const e of book.entries) {
      if (e.k !== 'ex') continue
      const day = `${book.year}-${pad(e.m)}-${pad(e.d)}`, own = list.find((b) => monthPaid(b, e.id)), like = own ? [] : same(e.tag, EMI_TAG) ? list.filter((b) => same(b.n, e.n)) : []
      const b = own ?? (like.length === 1 ? like[0] : undefined)
      if (!b) continue
      const k = `${b.id} ${own ? monthPaid(b, e.id) : day.slice(0, 7)}`
      paid.set(k, [...(paid.get(k) ?? []), { day, e }])
    }
  }
  return list.map((b) => {
    // One without an end shows the year ahead.
    const count = b.times || Array.from({ length: 600 }, (_, i) => i).findIndex((i) => dayOf(b, i).slice(0, 7) > addMonths(here, 12))
    const turns = Array.from({ length: Math.max(1, count) }, (_, i): Turn => { const day = dayOf(b, i), month = day.slice(0, 7), p = paid.get(`${b.id} ${month}`) ?? []; return { month, day, paid: p, a: p.length ? cents(p.reduce((t, x) => t + x.e.a, 0)) : usual(b, i) } })
    const open = turns.filter((t) => t.month >= here && !t.paid.length)
    return { b, turns, next: open[0], left: open.length, owing: sum(open.map((t) => t.a)), ends: turns[turns.length - 1].month }
  }).sort((x, y) => (x.next?.day ?? '9').localeCompare(y.next?.day ?? '9') || x.b.n.localeCompare(y.b.n))
}

/** Where an EMI ends when it is closed on that day: the last month due by then, or the first one if none was. open is about how much of the loan is not paid yet. */
export function endOf(e: Emi, day: string) {
  const at = Math.max(0, e.turns.findLastIndex((t) => t.month <= day.slice(0, 7))), turn = e.turns[at], c = e.b.cost
  const before = c && cents(c.loan - sum(c.pays.slice(0, at).map((x, i) => x - c.interest[i])))
  return { at, turn, before, open: c && before !== undefined ? cents(Math.max(0, before - (turn.paid.length ? c.pays[at] - c.interest[at] : 0))) : undefined, later: e.turns.slice(at + 1).some((t) => t.paid.length > 0) }
}
/** Whether a, paid for that month, is about everything that was still open, so it probably closed the EMI. */
export function mayClose(e: Emi, month: string, a: number) {
  const at = e.turns.findIndex((t) => t.month === month), rest = e.turns.slice(at + 1), c = e.b.cost
  if (at < 0 || !e.b.times || !rest.length || rest.some((t) => t.paid.length) || !(a > e.b.a * 1.5)) return false
  const open = c ? c.loan - sum(c.pays.slice(0, at).map((x, i) => x - c.interest[i])) : e.b.a * (rest.length + 1) * 0.9
  return a >= open * 0.97
}
/** The EMI after a closing payment of a on that day. Its last month pays the rest of the loan, and what was paid on top counts as interest with its GST. */
export function closed(e: Emi, day: string, a: number): Bill {
  const { at, turn, before } = endOf(e, day), { cost: c, ...b } = e.b
  if (!c || before === undefined) return { ...b, times: at + 1 }
  const spent = cents(a + (turn.paid.length ? turn.a : 0)), part = cents(Math.max(0, spent - before) / (1 + c.gst / 100))
  return { ...b, times: at + 1, cost: { ...c, pays: [...c.pays.slice(0, at), cents(Math.min(before, spent) + part)], interest: [...c.interest.slice(0, at), part] } }
}

/** What was paid for an EMI in the month it was due, or its usual amount. */
export const amountIn = (l: Emi[], b: Bill, month: string) => l.find((x) => x.b.id === b.id)?.turns.find((t) => t.month === month)?.a ?? b.a

/** EMIs that a credit card's coming bills will have on them, and that are not among its expenses yet. */
export function plannedOf(l: Emi[], cards: Card[], today: string): Planned[] {
  const from = addMonths(today.slice(0, 7), -2), to = addMonths(today.slice(0, 7), 13)
  return l.flatMap(({ b, turns }) => {
    const card = cards.find((c) => c.name === b.via)
    if (!card || !hasDates(card)) return []
    return turns.filter((t) => t.month >= from && t.month <= to && !t.paid.length && billFor(card, t.day).due >= today).map((t) => ({ card: card.name, day: t.day, n: b.n, a: t.a, id: b.id, emi: true }))
  })
}
/** EMIs of a credit card that were paid from an account or by UPI. Only a payment of about one instalment counts: a statement does not have a closing payment or its charge on it. */
export const apartOf = (l: Emi[]): Apart[] => l.flatMap(({ b, turns }) => (b.via ? turns.flatMap((t) => {
  const paid = t.paid.find((x) => x.e.type !== CREDIT && Math.abs(x.e.a - b.a) <= b.a / 4)
  return paid ? [{ card: b.via!, due: t.day, paid }] : []
}) : []))
/** The month of an EMI that a payment on that day is for: that month's, or else the next one still to pay. */
export const monthFor = (e: Emi, day: string) => e.turns.find((t) => t.month === day.slice(0, 7) && !t.paid.length) ?? e.next

/** The same for recurring payments, up to a year ahead. One counts from today until its day, or until an expense with its name is entered that month. After its day it is left to your expenses, as those often have another name. */
export function plannedBills(l: Bill[], books: Book[], cards: Card[], today: string): Planned[] {
  const here = today.slice(0, 7), done = (b: Bill, day: string) => books.some((k) => k.year === Number(day.slice(0, 4)) && k.entries.some((e) => e.k === 'ex' && e.m === Number(day.slice(5, 7)) && same(e.n, b.n)))
  return l.flatMap((b) => {
    const card = !isEmi(b) && !isSalary(b) && b.card ? cards.find((c) => c.name === b.via) : undefined
    if (!card || !hasDates(card)) return []
    return Array.from({ length: 14 }, (_, i) => turnIn(b, addMonths(here, i))).filter((turn) => turn >= 0).map((turn) => dayOf(b, turn)).filter((day) => day >= today && !done(b, day)).map((day) => ({ card: card.name, day, n: b.n, a: b.a, id: b.id, emi: false }))
  })
}

/** The month a new expense pays, going by its name and date. */
export function paysOf(l: Emi[], n: string, day: string) {
  const like = l.filter((x) => same(x.b.n, n)), t = like.length === 1 ? like[0].turns.find((x) => x.month === day.slice(0, 7) && !x.paid.length) : undefined
  return t && { b: like[0].b, month: t.month, a: t.a }
}

/** What the form starts with. A credit card's interest has 18% GST, also when the PDF leaves that out. The PDF can be months old, so the next payment and the months left are worked out for today. */
export function fromRead(r: EmiRead, cards: Card[], today: string) {
  const here = today.slice(0, 7), seen = r.next || r.first, about: Bill = { year: 0, id: '', kind: 'EMI', n: '', a: 0, start: seen, every: 1, times: 0 }
  let gone = 0
  while (seen && dayOf(about, gone).slice(0, 7) < here && gone < 600) gone++
  // Counted from the first payment when the PDF has it, or else from what it says is left.
  const began = r.first && seen ? Array.from({ length: 600 }, (_, i) => i).find((i) => addMonths(r.first, i) >= addMonths(seen, gone)) ?? 0 : 0
  const left = r.total && r.first ? r.total - began : r.left !== null ? r.left - gone : null
  const text = (x: number | null) => (x === null ? '' : String(x)), via = named(cards, r.card)?.name ?? '', pays = r.pays.length && r.pays.length === r.total ? r.pays : []
  return { loan: text(r.loan), rate: text(r.rate), gst: text(r.gst ?? (via && (pays.length || r.rate) ? 18 : null)), fee: text(r.fee), pays, interest: pays.length ? r.interest : [], n: r.n, a: r.a ? String(r.a) : '', day: seen && dayOf(about, gone), left: left === null ? '' : String(Math.max(0, left)), total: r.total ? String(r.total) : '', via }
}
export type EmiStart = ReturnType<typeof fromRead>

/** What another PDF adds to a saved EMI. What the PDF leaves out stays as it was. The name stays, because payments are found by it. */
export function addRead(r: EmiRead, s: EmiStart, b: Bill): EmiStart {
  const c = b.cost, or = (x: string, old?: number) => x || (old ? String(old) : '')
  const gst = r.gst !== null ? s.gst : c ? String(c.gst) : s.gst || (b.card && (s.pays.length || s.rate) ? '18' : '')
  return { ...s, n: b.n, a: or(s.a, b.a), loan: or(s.loan, c?.loan), rate: s.rate || (c ? String(c.rate) : ''), gst, fee: or(s.fee, c?.fee) }
}
