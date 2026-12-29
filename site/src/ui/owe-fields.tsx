import { mon, today } from '../lib/format'
import type { Owed } from '../lib/types'

/** What is typed about money to collect. An empty amount means all of it. Who pays is the tag. */
export interface Owe { a: string; due: string }

/** 2027-01 */
export const monthKey = (y: number, m: number) => { const d = new Date(y, m - 1, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
export const monthLabel = (v: string) => `${mon(Number(v.slice(5, 7)))} ${v.slice(0, 4)}`
/** 2026-12-05 becomes 5 December 2026 */
export const dayLabel = (v: string) => `${Number(v.slice(8))} ${monthLabel(v)}`

/** All of it, next month. */
export const newOwe = (): Owe => { const now = today(); return { a: '', due: monthKey(now.y, now.m + 1) } }
export const oweOf = (c: Owed, whole?: number): Owe => ({ a: c.a === whole ? '' : String(c.a), due: c.due })

export function DueField({ value, onChange }: { value: string; onChange: (due: string) => void }) {
  const now = today(), next = monthKey(now.y, now.m + 1), here = monthKey(now.y, now.m)
  const months = [...new Set([value, ...Array.from({ length: 13 }, (_, i) => monthKey(now.y, now.m + i))])].sort()
  return <label><span>Collect in</span><select className="field" name="due" value={value} onChange={(e) => onChange(e.target.value)}>{months.map((x) => <option key={x} value={x}>{x === here ? 'This month' : x === next ? 'Next month' : monthLabel(x)}</option>)}</select></label>
}

export function OweFields({ value, whole, onChange }: { value: Owe; /** The expense's amount as typed, when it can be left out here. */ whole?: string; onChange: (v: Owe) => void }) {
  return (
    <div className="g2">
      <label><span>Amount to collect</span><input className="field" name="owed" inputMode="decimal" autoComplete="off" placeholder={whole === undefined ? '0' : whole || 'All of it'} value={value.a} onChange={(e) => onChange({ ...value, a: e.target.value })} /></label>
      <DueField value={value.due} onChange={(due) => onChange({ ...value, due })} />
    </div>
  )
}
