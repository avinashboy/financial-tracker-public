import { daysIn, mon, sum } from './format'
import type { Bill, Book } from './types'

/* A month is written 2027-01, and a day 2027-01-05. */
const pad = (n: number) => String(n).padStart(2, '0')
const between = (from: string, to: string) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7))
export const addMonths = (month: string, by: number) => { const at = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + by; return `${Math.floor(at / 12)}-${pad((at % 12) + 1)}` }

/** Which payment falls in that month, counted from 0, or -1 for none. */
export function turnIn(b: Bill, month: string) {
  const at = between(b.start, month) / b.every
  return at >= 0 && Number.isInteger(at) && (!b.times || at < b.times) ? at : -1
}
/** The first payment on that day or later, or null when all are paid. */
export function nextTurn(b: Bill, day: string) {
  let at = Math.max(0, Math.ceil(between(b.start, day) / b.every))
  if (dayOf(b, at) < day) at++
  return b.times && at >= b.times ? null : at
}
/** The day of one payment. What is due on the 31st is due on the last day of a shorter month. */
export function dayOf(b: Bill, turn: number) {
  const month = addMonths(b.start, turn * b.every)
  return `${month}-${pad(Math.min(Number(b.start.slice(8)), daysIn(Number(month.slice(0, 4)), Number(month.slice(5, 7)))))}`
}
export const isSalary = (b: Bill) => b.kind === 'Salary'
/** What leaves your account that month. What is paid with a credit card is on that card's bill. */
export const billsIn = (l: Bill[], month: string) => l.filter((b) => !isSalary(b) && !b.card && turnIn(b, month) >= 0).sort((a, b) => a.start.slice(8).localeCompare(b.start.slice(8)) || b.a - a.a)
export const total = (l: Bill[]) => l.reduce((t, b) => t + b.a, 0)

export interface Ahead { b: Bill; days: string[]; t: number }
const cents = (n: number) => Math.round(n * 100) / 100
/** Every payment, by card too, in a number of whole months from one month on, and not before the day after. The soonest is first. */
export function ahead(l: Bill[], from: string, months: number, after = ''): Ahead[] {
  return l.filter((b) => !isSalary(b)).map((b) => {
    const days = Array.from({ length: months }, (_, i) => turnIn(b, addMonths(from, i))).filter((turn) => turn >= 0).map((turn) => dayOf(b, turn)).filter((day) => day >= after)
    return { b, days, t: cents(b.a * days.length) }
  }).filter((x) => x.days.length).sort((x, y) => x.days[0].localeCompare(y.days[0]) || y.t - x.t)
}
/** The tags in use, by name. */
export const billTags = (l: Bill[]) => [...new Set(l.filter((b) => !isSalary(b) && b.tag).map((b) => b.tag!))].sort((a, b) => a.localeCompare(b))
export const totalAhead = (l: Ahead[]) => cents(l.reduce((t, x) => t + x.t, 0))

/** The salary you set, or else the latest one among your income. books are newest first. */
export function salaryOf(l: Bill[], books: Book[]): { a: number; from: string } | null {
  const set = l.find(isSalary)
  if (set) return { a: set.a, from: '' }
  for (const b of books) {
    const paid = b.entries.filter((e) => e.k === 'inc' && e.a > 0 && e.tag.toLowerCase() === 'salary')
    if (!paid.length) continue
    const m = Math.max(...paid.map((e) => e.m))
    return { a: sum(paid.filter((e) => e.m === m)), from: mon(m) }
  }
  return null
}
