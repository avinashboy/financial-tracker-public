import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { daysIn, today } from '../lib/format'
import { MONTHS, type Kind } from '../lib/types'
import { useView } from './context'
import { Icon } from './Icon'

/** Hides the sidebar, or brings it back. Phones have a tab bar instead. */
export const SideButton = ({ shown, onClick }: { shown: boolean; onClick: () => void }) => (
  <button className="sideb" id="sideb" onClick={onClick} aria-expanded={shown} aria-label={shown ? 'Hide sidebar' : 'Show sidebar'} title={shown ? 'Hide sidebar' : 'Show sidebar'}><Icon n="side" /></button>
)

/** period can be the year alone, for pages that always show all 12 months. */
export function Head({ title, add = 'ex', period = true, mark, action }: { title: string; add?: Kind; period?: boolean | 'year'; mark?: ReactNode; action?: ReactNode }) {
  const v = useView(), { y, m, d, go } = v, now = today()
  // The last ten years can always be chosen, with or without a sheet.
  const years = [...new Set([...v.book.years, ...Array.from({ length: 10 }, (_, i) => now.y - i), y])].sort((a, b) => b - a)
  // The arrows move by day while one is chosen, and by month otherwise.
  const to = (by: number) => {
    if (!d) return go({ m: m + by })
    const next = new Date(y, m - 1, d + by)
    go({ m: next.getMonth() + 1, d: next.getDate() })
  }
  const unit = d ? 'day' : 'month'
  return (
    <div className="head">
      {!v.side && <SideButton shown={false} onClick={v.toggleSide} />}
      <h1>{mark}{title}{v.status && <span className="status" role="status">{v.status}</span>}</h1>
      {period && <>
        {period === true && <Link className="gear" to="/settings" aria-label="Settings"><Icon n="set" /></Link>}
        <div className={period === 'year' ? 'period yonly' : 'period'}>
          <select className="yr" aria-label="Year" value={y} onChange={(e) => { const next = Number(e.target.value); go({ y: next, m, d: m && d <= daysIn(next, m) ? d : 0 }) }}>{years.map((x) => <option key={x}>{x}</option>)}</select>
          {period === true && <><button onClick={() => to(-1)} aria-label={`Previous ${unit}`} disabled={d ? m === 1 && d === 1 : m <= 1}><Icon n="l" /></button>
          <select className="mon" aria-label="Month" value={m} onChange={(e) => go({ m: Number(e.target.value) })}><option value={0}>All months</option>{MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select>
          {m > 0 && <select className="day" aria-label="Day" value={d} onChange={(e) => go({ m, d: Number(e.target.value) })}><option value={0}>All days</option>{Array.from({ length: daysIn(y, m) }, (_, i) => <option key={i} value={i + 1}>{i + 1} {new Date(y, m - 1, i + 1).toLocaleDateString('en-IN', { weekday: 'short' })}</option>)}</select>}
          <button onClick={() => to(1)} aria-label={`Next ${unit}`} disabled={m === 12 && (!d || d === 31)}><Icon n="r" /></button></>}
        </div>
        {period === true && !v.book.missing && <button className="btn primary add" disabled={v.loading} onClick={() => v.add(add)}>Add {add === 'ex' ? 'expense' : 'income'}</button>}
      </>}
      {action}
    </div>
  )
}
