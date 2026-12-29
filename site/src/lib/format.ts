import { MONTHS, type Book, type Entry, type Kind } from './types'

export const inr = (n: number) => {
  const f = Math.abs(n % 1) > 0.004 ? 2 : 0
  return (n < 0 ? '−' : '') + '₹' + Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: f, maximumFractionDigits: f })
}
export const inr0 = (n: number) => inr(Math.round(n))
export const short = (n: number) => (n >= 1e5 ? '₹' + (n / 1e5).toFixed(n % 1e5 ? 1 : 0) + 'L' : n >= 1e3 ? '₹' + Math.round(n / 1e3) + 'k' : '₹' + n)
export const sum = (a: Entry[]) => a.reduce((t, e) => t + e.a, 0)
export const count = (n: number) => n + (n === 1 ? ' entry' : ' entries')
export const mon = (m: number) => MONTHS[m - 1]
export const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate()
export const date = (ms: number) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
export const parseAmount = (v: string) => (/^[\d,]*\.?\d*$/.test(v.trim()) && /\d/.test(v) ? Number(v.replace(/,/g, '')) : NaN)

export interface Group { k: string; v: Entry[]; t: number }
export function group(a: Entry[], by: (e: Entry) => string | undefined): Group[] {
  const o = new Map<string, Entry[]>()
  a.forEach((e) => { const k = by(e) || 'Not set'; o.set(k, [...(o.get(k) ?? []), e]) })
  return [...o].map(([k, v]) => ({ k, v, t: sum(v) })).sort((x, y) => y.t - x.t)
}
/** month 0 means the whole year, and day 0 the whole month */
export const pick = (b: Book, k: Kind, m: number, d = 0) => b.entries.filter((e) => e.k === k && (!m || e.m === m) && (!d || e.d === d))
export const newest = (a: Entry, b: Entry) => b.m - a.m || b.d - a.d

/** A budget carries on to later months of the year until another one is set. */
export function budgetOf(b: Pick<Book, 'budgets'>, m: number) {
  for (let i = m - 1; i >= 0; i--) { const x = b.budgets[i]; if (x !== null && x !== undefined) return x }
  return 0
}
/** 2026-12-24 */
export const todayKey = () => { const t = today(); return `${t.y}-${String(t.m).padStart(2, '0')}-${String(t.d).padStart(2, '0')}` }
export const today = () => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() } }
