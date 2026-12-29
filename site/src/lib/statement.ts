import { CREDIT, isPayment, type Bought } from './cards'
import { sum } from './format'
import type { Book, Statement, StatementLine } from './types'

const cents = (n: number) => Math.round(n * 100) / 100
const total = (l: StatementLine[], ...kinds: StatementLine['kind'][]) => cents(l.reduce((t, x) => t + (kinds.includes(x.kind) ? x.a : 0), 0))
const DAY = 86_400_000
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2))
const alike = (a: string, b: string) => { const x = words(a); return [...words(b)].some((w) => x.has(w)) }

/** Days between buying something and the bank writing it down. */
const LATE = 5

export interface Pair { line: StatementLine; own: Bought }
export interface Check {
  same: Pair[]
  /** Clearly the same purchase, with another amount. */
  off: Pair[]
  /** On the statement and not in the sheet. */
  missing: StatementLine[]
  /** In the sheet and not on the statement. */
  extra: Bought[]
  bank: number; sheet: number; refunds: number; paid: number
}

/** Goes through a statement line by line and looks for each purchase and charge among the card's own expenses. */
export function check(s: Pick<Statement, 'card' | 'from' | 'to' | 'lines'>, books: Book[]): Check {
  const pad = (n: number) => String(n).padStart(2, '0')
  const own = books.flatMap((b) => b.entries.filter((e) => e.k === 'ex' && e.type === CREDIT && e.card === s.card && !isPayment(e)).map((e): Bought => ({ day: `${b.year}-${pad(e.m)}-${pad(e.d)}`, e })))
  const lines = s.lines.filter((l) => l.kind === 'purchase' || l.kind === 'fee')
  // The surest pairs are made first: the same amount, then less than a rupee apart, then the same shop a few days apart.
  const pairs: { line: StatementLine; own: Bought; cost: number }[] = []
  for (const line of lines) for (const o of own) {
    const apart = days(line.day, o.day), diff = Math.abs(line.a - o.e.a), named = alike(line.n, o.e.n)
    if (apart > LATE) continue
    if (diff < 0.005) pairs.push({ line, own: o, cost: apart - (named ? 0.5 : 0) })
    else if (diff < 1) pairs.push({ line, own: o, cost: 10 + apart - (named ? 0.5 : 0) })
    else if (named && apart <= 2 && diff <= Math.max(line.a, o.e.a) / 2) pairs.push({ line, own: o, cost: 20 + apart + diff / Math.max(line.a, o.e.a) })
  }
  const used = new Set<object>(), same: Pair[] = [], off: Pair[] = []
  for (const p of pairs.sort((a, b) => a.cost - b.cost)) {
    if (used.has(p.line) || used.has(p.own)) continue
    used.add(p.line).add(p.own)
    ;(p.cost < 9.5 ? same : off).push({ line: p.line, own: p.own })
  }
  const extra = own.filter((o) => !used.has(o) && o.day >= s.from && o.day <= s.to), sheet = [...same, ...off].map((p) => p.own).concat(extra)
  return { same, off, missing: lines.filter((l) => !used.has(l)), extra, bank: total(lines, 'purchase', 'fee'), sheet: cents(sum(sheet.map((x) => x.e))), refunds: total(s.lines, 'refund'), paid: total(s.lines, 'payment') }
}

/** How far the lines are from the total on the statement. 0 means everything was read. null means the previous balance is not known, so it cannot be told. */
export const gap = (s: Pick<Statement, 'total' | 'before' | 'lines'>) => (s.before === null ? null : cents(s.total - (s.before + total(s.lines, 'purchase', 'fee') - total(s.lines, 'refund', 'payment'))))
