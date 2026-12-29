import { parseAmount } from './format'

/* Dividing one expense between people. It is worked out in paise, so the parts always add up to exactly the whole. */

export type How = 'even' | 'amount' | 'share' | 'percent'
/** who is the person's tag, or empty for one who has no name yet. a and p are the amount and percentage as typed. Without them the person gets an equal part of what is left. */
export interface Person { id: string; who: string; on: boolean; shares: number; a?: string; p?: string }
/** all: you paid for everyone and collect the rest. mine: only your own share is saved. */
export interface Split { how: How; people: Person[]; due: string; save: 'all' | 'mine' }
/** The first person is always you. */
export const ME = 'me'
export const MOST = 20
export const person = (who = '', id: string = crypto.randomUUID()): Person => ({ id, who, on: true, shares: 1 })

/** Divides units by weight. What can not be divided goes one by one to the last people, as in 166.66, 166.67, 166.67. */
export function spread(units: number, weights: number[]) {
  const all = weights.reduce((t, w) => t + w, 0), parts = weights.map((w) => (all ? Math.floor((units * w) / all) : 0))
  let over = all ? units - parts.reduce((t, p) => t + p, 0) : 0
  for (let i = parts.length - 1; over > 0; i = i ? i - 1 : parts.length - 1) if (weights[i]) { parts[i]++; over-- }
  return parts
}

/** Typed parts stay, and everyone else shares the rest equally. left is what nobody has, or below 0 when it is too much. */
function fill(whole: number, typed: (number | undefined)[], on: boolean[]) {
  const left = whole - typed.reduce<number>((t, v, i) => t + (on[i] ? (v ?? 0) : 0), 0), open = typed.map((v, i) => (on[i] && v === undefined ? 1 : 0)), some = open.includes(1)
  const rest = spread(Math.max(0, left), open)
  return { parts: typed.map((v, i) => (on[i] ? (v ?? rest[i]) : 0)), left: some && left >= 0 ? 0 : left }
}

/** parts are in rupees and percents in percent, one for each person. */
export function divide(s: Split, total: number): { parts: number[]; percents: number[]; left: number; bad: boolean } {
  const whole = total > 0 ? Math.round(total * 100) : 0, on = s.people.map((p) => p.on)
  const read = (v?: string) => (v === undefined || !v.trim() ? undefined : Math.round(parseAmount(v) * 100))
  const typed = s.people.map((p) => (s.how === 'amount' ? read(p.a) : s.how === 'percent' ? read(p.p) : undefined)), bad = typed.some((v, i) => on[i] && Number.isNaN(v))
  const safe = typed.map((v) => (Number.isNaN(v) ? 0 : v)), none = s.people.map(() => 0), money = (l: number[]) => l.map((v) => v / 100)
  if (s.how === 'amount') { const f = fill(whole, safe, on); return { parts: money(f.parts), percents: none, left: f.left / 100, bad } }
  if (s.how === 'percent') {
    const f = fill(10_000, safe, on)
    return { parts: money(f.left ? f.parts.map((p) => Math.round((whole * p) / 10_000)) : spread(whole, f.parts)), percents: money(f.parts), left: f.left / 100, bad }
  }
  return { parts: money(spread(whole, s.people.map((p) => (p.on ? (s.how === 'share' ? p.shares : 1) : 0)))), percents: none, left: 0, bad: false }
}
