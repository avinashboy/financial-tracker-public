import { useEffect, useRef, useState } from 'react'
import { count, daysIn, group, inr, inr0, mon, pick, short, sum, today } from '../lib/format'
import { calm } from '../lib/spring'
import { EMOTIONS, MONTHS, type Entry } from '../lib/types'
import { Bars, Empty, Legend, Panel, Seg, vars } from './bits'
import { useView } from './context'
import { Icon } from './Icon'

const byFeeling = (a: Entry, b: Entry) => EMOTIONS.indexOf(a.emo!) - EMOTIONS.indexOf(b.emo!)

/** One square per expense: by day for a month, by month for a year. */
export function Squares({ ex }: { ex: Entry[] }) {
  const { y, m, d, edit, go } = useView()
  if (!ex.length) return <Empty k="ex" />
  if (m) {
    return (
      <div className="days" style={vars({ '--n': daysIn(y, m) })}>
        {Array.from({ length: daysIn(y, m) }, (_, i) => (
          <div className={'col' + (i === 0 || (i + 1) % 5 === 0 ? ' lab5' : '') + (d === i + 1 ? ' on' : '')} key={i}>
            <div className="stack">
              {ex.filter((e) => e.d === i + 1).sort(byFeeling).map((e) => {
                const tip = `${e.n}\n${inr(e.a)}, ${e.emo}`
                return <button key={e.id} className={'sq ' + e.emo} data-tip={tip} aria-label={tip} onClick={() => edit(e)} />
              })}
            </div>
            <span className="num">{i + 1}</span>
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="days yr" style={vars({ '--n': 12 })}>
      {MONTHS.map((n, i) => {
        const t = ex.filter((e) => e.m === i + 1).sort(byFeeling)
        const tip = `${n}, ${count(t.length)}\n${EMOTIONS.map((x) => x + ' ' + t.filter((e) => e.emo === x).length).join('\n')}`
        return (
          <button className="col" key={n} onClick={() => go({ m: i + 1 })} aria-label={`Open ${n}, ${count(t.length)}`} data-tip={tip}>
            <div className="stack">{t.map((e) => <i key={e.id} className={'sq ' + e.emo} />)}</div><span>{n.slice(0, 3)}</span>
          </button>
        )
      })}
    </div>
  )
}

interface Row { n: number; name: string; label: string; on: boolean; i: number; s: number }

/** Very large values are cut so the other bars stay readable. */
function scale(rows: Row[]) {
  const tops = rows.map((r) => Math.max(r.i, r.s)).filter(Boolean).sort((a, b) => b - a)
  let c = 0
  if (tops.length > 4) for (let i = 0; i < 3; i++) if (tops[i] > tops[i + 1] * 2.5) c = i + 1
  const raw = tops[c] || 1e5, p = 10 ** Math.floor(Math.log10(raw / 3))
  const step = [1, 2, 5, 10].map((x) => x * p).find((s) => raw / s <= 5) ?? 10 * p
  const top = Math.ceil((raw * 1.02) / step) * step
  return { step, top, cut: c ? rows.filter((r) => Math.max(r.i, r.s) > top) : [] }
}

/** With ranked, the days are in order of spending, so only spending is drawn and every day is labelled. */
function Columns({ rows, ranked, s: { step, top, cut }, onPick }: { ranked?: boolean; rows: Row[]; s: ReturnType<typeof scale>; onPick: (n: number) => void }) {
  const bar = (v: number, c: string) => v > 0 && <b className={cut.length && v > top ? 'cut' : ''} style={vars({ '--c': `var(--${c})`, height: Math.min(v / top, 1) * 100 + '%' })} />
  return (
    <div className={ranked ? 'months ranked' : 'months'} style={vars({ '--n': rows.length })}>
      <div className="grid">{Array.from({ length: Math.round(top / step) + 1 }, (_, i) => <i key={i} style={{ bottom: ((i * step) / top) * 100 + '%' }}><span className="num">{short(i * step)}</span></i>)}</div>
      {rows.map((r, i) => (
        <button key={r.name} className={'mo' + (r.on ? ' on' : '') + (i === 0 || (i + 1) % 5 === 0 ? ' lab5' : '')} onClick={() => onPick(r.n)}
          aria-label={`${r.name}: income ${inr(r.i)}, spent ${inr(r.s)}`} data-tip={`${r.name}\nIncome ${inr(r.i)}\nSpent ${inr(r.s)}\nBalance ${inr(r.i - r.s)}`}>
          {!ranked && bar(r.i, 'income')}{bar(r.s, 'spent')}<em>{r.label}</em>
        </button>
      ))}
    </div>
  )
}

const Money = ({ r }: { r: Row }) => (
  <><td className="r num" data-l="Income">{inr0(r.i)}</td><td className="r num" data-l="Spent">{inr0(r.s)}</td><td className="r num" data-l="Balance">{inr0(r.i - r.s)}</td></>
)

export function Monthly() {
  const { book, m, go } = useView()
  const rows = MONTHS.map((name, i) => ({ n: i + 1, name, label: name.slice(0, 3), on: m === i + 1, i: sum(pick(book, 'inc', i + 1)), s: sum(pick(book, 'ex', i + 1)) }))
  const s = scale(rows)
  return (
    <>
      <Columns rows={rows} s={s} onPick={(n) => go({ m: n })} />
      {s.cut.map((h) => <p className="small muted gap" key={h.name}>{h.name}'s bars are cut to fit: {inr0(h.i)} in, {inr0(h.s)} out.</p>)}
      <details><summary>View as a table</summary>
        <table className="dt"><thead><tr><th>Month</th><th className="r">Income</th><th className="r">Spent</th><th className="r">Balance</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.name}><td className="k">{r.name}</td><Money r={r} /></tr>)}</tbody></table>
      </details>
    </>
  )
}

type Order = 'date' | 'high' | 'low'
const ORDERS: Order[] = ['date', 'high', 'low']

/** Always the whole month. Choosing a day here is the same as choosing it in the day menu, so the rest of the page follows. */
export function Daily() {
  const { book, y, m, d: chosen, go } = useView()
  const now = today(), n = daysIn(y, m || 1), ex = pick(book, 'ex', m), inc = pick(book, 'inc', m)
  const [order, setOrder] = useState<Order>(() => ORDERS.find((x) => x === localStorage.getItem('days')) ?? 'date')
  // Until a day is chosen, the panel shows today, the last day with entries, or the first bar in order of spending.
  const first = !chosen && order !== 'date' && group(ex, (e) => String(e.d)).sort((p, q) => (order === 'high' ? q.t - p.t : p.t - q.t) || Number(p.k) - Number(q.k)).find((x) => x.t > 0)
  const d = chosen || (first ? Number(first.k) : now.y === y && now.m === m ? now.d : Math.min(n, Math.max(1, ...ex.map((e) => e.d), ...inc.map((e) => e.d))))
  const choose = (day: number) => go({ d: day })
  // On a narrow screen the ranked bars scroll sideways, so the chosen day is kept in view.
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = strip.current, on = box?.querySelector<HTMLElement>('.on')
    if (box && on) box.scrollTo({ left: on.offsetLeft + on.offsetWidth / 2 - box.clientWidth / 2, behavior: calm() ? 'auto' : 'smooth' })
  }, [d, order])
  if (!m) return <Panel title="Day by day" className="o2" id="daily"><p className="muted">Choose a month to see what came in and went out each day.</p></Panel>
  const rows = Array.from({ length: n }, (_, i) => {
    const e = ex.filter((x) => x.d === i + 1)
    return { n: i + 1, name: `${i + 1} ${mon(m)}`, label: String(i + 1), on: d === i + 1, i: sum(inc.filter((x) => x.d === i + 1)), s: sum(e), cards: group(e, (x) => x.card) }
  })
  const ranked = order !== 'date', sorted = (a: typeof rows, o: Order) => (o === 'date' ? a : [...a].sort((p, q) => (o === 'high' ? q.s - p.s : p.s - q.s) || p.n - q.n))
  const spent = rows.filter((q) => q.s > 0), shown = ranked ? sorted(spent, order) : rows, idle = n - spent.length
  const r = rows[d - 1], s = scale(ranked ? shown.map((q) => ({ ...q, i: 0 })) : rows), used = sorted(rows.filter((q) => q.i || q.s), order)
  // The arrows follow the order of the bars.
  const at = shown.findIndex((q) => q.n === d), step = (by: number) => choose(shown[at + by].n)
  const sort = (o: Order) => {
    localStorage.setItem('days', o)
    setOrder(o)
  }
  return (
    <Panel title={`Day by day in ${mon(m)}`} className="o2" id="daily" side={<Legend income={ranked ? null : undefined} />}>
      <div className="dsort">
        <Seg value={ranked ? 'spent' : 'date'} options={[['date', 'By date'], ['spent', 'By spending']]} onChange={(v) => sort(v === 'date' ? 'date' : ranked ? order : 'high')} />
        {ranked && <button className={'btn rev ' + order} onClick={() => sort(order === 'high' ? 'low' : 'high')} title={order === 'high' ? 'Show lowest first' : 'Show highest first'}><Icon n="rev" />{order === 'high' ? 'Highest first' : 'Lowest first'}</button>}
      </div>
      <div className="dayg">
        <div>
          {shown.length ? <div ref={strip} className={ranked ? 'hscroll' : undefined}><Columns rows={shown} ranked={ranked} s={s} onPick={choose} /></div> : <p className="muted">No spending in {mon(m)}.</p>}
          {s.cut.length > 0 && <p className="small muted gap">Cut to fit: {s.cut.map((h) => ranked ? `${h.name} (${inr0(h.s)})` : `${h.name} (${inr0(h.i)} in, ${inr0(h.s)} out)`).join(', ')}.</p>}
          {ranked && shown.length > 0 && idle > 0 && <p className="small muted gap">{idle} {idle === 1 ? 'day' : 'days'} without spending {idle === 1 ? 'is' : 'are'} left out.</p>}
        </div>
        <div className="dayd">
          <div className="dayh">
            <button className="x" onClick={() => step(-1)} aria-label="Previous day" disabled={at <= 0}><Icon n="l" /></button>
            <div aria-live="polite"><b>{d} {mon(m)}</b><p className="small muted">{new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'long' })}</p></div>
            <button className="x" onClick={() => step(1)} aria-label="Next day" disabled={at === shown.length - 1}><Icon n="r" /></button>
          </div>
          <dl className="dayf"><div><dt>Income</dt><dd className="num">{inr0(r.i)}</dd></div><div><dt>Spent</dt><dd className="num">{inr0(r.s)}</dd></div></dl>
          <p className="lab">Spent by card</p>{r.cards.length ? <Bars cards rows={r.cards} /> : <p className="muted">No spending this day.</p>}
        </div>
      </div>
      {used.length > 0 && (
        <details><summary>View every day as a table</summary><div className="wide">
          <table className="dt"><thead><tr><th>Day</th><th className="r">Income</th><th className="r">Spent</th><th className="r">Balance</th><th>Spent by card</th></tr></thead>
            <tbody>{used.map((q) => <tr key={q.name}><td className="k">{q.name}</td><Money r={q} /><td className="cc">{q.cards.map((k) => <span key={k.k}>{k.k} <span className="num">{inr0(k.t)}</span></span>)}</td></tr>)}</tbody></table>
        </div></details>
      )}
    </Panel>
  )
}
