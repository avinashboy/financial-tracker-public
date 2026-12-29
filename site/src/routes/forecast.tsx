import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { Fragment, useState } from 'react'
import { addMonths, dayOf, isSalary, nextTurn, turnIn } from '../lib/bills'
import { boughtOf, SAFE, usedOf, type Bought, type CardBill } from '../lib/cards'
import { isEmi } from '../lib/emi'
import { inr, todayKey } from '../lib/format'
import type { Bill, Card } from '../lib/types'
import { Bank } from '../ui/bank'
import { BillForm, everyLabel, SalaryForm, thisMonth, useForecast } from '../ui/bills'
import { Panel } from '../ui/bits'
import { useView } from '../ui/context'
import { explain } from '../ui/data'
import { Head } from '../ui/Head'
import { StatementLink } from '../ui/statement'
import { Icon } from '../ui/Icon'
import { dayLabel, monthLabel } from '../ui/owe-fields'
import { SECTIONS } from '../ui/sections'
import { ForecastBones } from '../ui/skeleton'

export const Route = createFileRoute('/forecast')({ component: Forecast, head: () => ({ meta: [{ title: 'Card forecast | Financial Tracker' }] }) })

/** What each credit card will take out of a coming month's salary, by its bill cycle and due date. */
function Forecast() {
  const { open, item, hidden } = useView(), f = useForecast(), here = thisMonth(), [month, setMonth] = useState(addMonths(here, 1)), name = monthLabel(month)
  const add = () => open((c) => <BillForm close={c} />), salaryForm = () => open((c) => <SalaryForm now={f.ready ? f.salary?.a : undefined} close={c} />)
  const head = <Head title="Card forecast" period={false} action={<Link className="btn primary" to="/statement" aria-label="PDF: check a card statement">PDF</Link>} />
  if (!f.ready) return <>{head}{f.error ? <section className="panel"><div className="empty"><p className="muted">{explain(f.error)}</p><button className="btn" onClick={f.retry}>Try again</button></div></section> : <ForecastBones />}</>

  const { bills, salary, unset, dated, made } = f, { cards, other, pay, rest, left } = f.look(month)
  const places = SECTIONS.filter((s) => (s.id === 'recurring' || s.id === 'emi') && !hidden.has(s.id)), later = bills.filter((b) => !isSalary(b) && !b.card && turnIn(b, month) < 0).sort((a, b) => a.n.localeCompare(b.n))
  // Three months from now at least, and as far as there is something to pay, up to a year.
  const months = Array.from({ length: 13 }, (_, i) => addMonths(here, i)), last = months.findLastIndex((x) => { const at = f.look(x); return at.pay > 0 || at.rest > 0 })
  return (
    <div className="cast">
      {head}
      {!dated.length && !unset.length && <section className="panel"><div className="empty"><p className="muted">You have no credit cards yet. Add them in Settings.</p><Link className="btn" to="/settings">Go to Settings</Link></div></section>}
      <div className={dated.length ? 'lanes trio' : 'lanes'}>
        {dated.length > 0 && <><div>
        <section className="panel">
          <p className="muted">Credit card bills in {name}</p><p className="answer num">{inr(pay)}</p>
          <div className="sumup">
            <button className="li bill" onClick={salaryForm}><span><b>Salary</b></span><b className="num">{salary ? inr(salary.a) : 'Set'}</b><Icon n="r" /></button>
            <div className="li"><div><b>Credit cards</b></div><b className="num">{inr(-pay)}</b></div>
            {rest > 0 && <div className="li"><div><b>Other bills</b></div><b className="num">{inr(-rest)}</b></div>}
            {salary && <div className="li"><div><b>{left < 0 ? 'Short by' : 'Left for you'}</b></div><b className="num">{inr(Math.abs(left))}</b></div>}
          </div>
        </section>
        <Panel className="late" title="Month by month" side={salary && <span className="small muted">Left of salary</span>}>
          {months.slice(0, Math.max(3, last) + 1).map((x) => {
            const at = f.look(x), all = at.pay + at.rest
            return <button key={x} className="li ahead" aria-pressed={x === month} onClick={() => { setMonth(x); scrollTo({ top: 0 }) }}><span><b>{monthLabel(x)}</b><small>{all ? `${inr(all)} to pay` : 'Nothing to pay yet'}</small></span><b className="num">{salary ? inr(at.left) : ''}</b></button>
          })}
        </Panel>
        </div>
        <div>
        <Panel title={`Cards to pay in ${name}`}>
          {!cards.length && <p className="muted">Nothing is on a bill for {name} yet.</p>}
          {cards.map((b) => <CardLine key={b.card.name} b={b} />)}
        </Panel>
        </div></>}
        <div className="last">
      {dated.some((c) => c.max) && <Panel title="Credit limits" side={<span className="small muted">Keep under {SAFE * 100}%</span>}>
        <div className="limits">{dated.filter((c) => c.max).map((c) => <Limit key={c.name} card={c} used={usedOf(made, c.name, todayKey())} />)}</div>
      </Panel>}
      {unset.length > 0 && <Panel title={dated.length ? 'Cards to finish' : 'Set up your credit cards'}>
        <p className="muted small">Select a card and fill in three things: its bill cycle, its due date and its credit limit.</p>
        {unset.map((c) => <button key={c.name} className="li" onClick={() => item('card', c.name)}><Bank card={c.name} type={c.type} /><span><b>{c.name}</b></span><Icon n="r" /></button>)}
      </Panel>}
      <details className="panel more"><summary><span>Other bills</span><span className="num muted">{inr(rest)}</span><Icon n="r" /></summary><div>
        <p className="muted small">{hidden.has('emi') ? 'Insurance' : 'EMIs, insurance'} and subscriptions that you do not pay with a credit card. What you do pay with a card is on that card's bill.{places.length > 0 && <> See them all in {places.map((s, i) => <Fragment key={s.id}>{i > 0 && ' and '}<Link to={s.to}>{s.label}</Link></Fragment>)}.</>}</p>
        {other.map((b) => <Line key={b.id} b={b} month={month} />)}
        {later.length > 0 && <><p className="lab gap">Not due in {name}</p>{later.map((b) => <Line key={b.id} b={b} />)}</>}
        <button className="btn gap" onClick={add}>Add a bill</button>
      </div></details>
        </div>
      </div>
    </div>
  )
}

/** How much of a card's limit is on it now, with a mark at the part to stay under. */
function Limit({ card, used }: { card: Card; used: number }) {
  const { item } = useView(), max = card.max!, part = used / max, room = max * SAFE - used, percent = Math.round(part * 100)
  return (
    <button className={room < 0 ? 'li limit hit' : 'li limit'} onClick={() => item('card', card.name)}>
      <Bank card={card.name} type={card.type} />
      <span><b>{card.name}</b><span className="track" role="progressbar" aria-label={`${card.name} limit used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(percent, 100)}><b style={{ width: Math.min(part * 100, 100) + '%' }} /><i style={{ left: SAFE * 100 + '%' }} /></span>
        <small>{inr(used)} of {inr(max)} used</small><small className="st">{room < 0 ? `Over ${SAFE * 100}% by ${inr(-room)}` : `You can spend ${inr(room)} more`}</small></span>
      <b className="num">{percent}%</b>
    </button>
  )
}

/** One card's bill. Opening it lists everything on it. */
function CardLine({ b }: { b: CardBill }) {
  const { item, hidden } = useView(), open = b.to >= todayKey()
  // A payment for one thing says which, and that thing says it is paid.
  const pair = (x: Bought, paid?: boolean) => { const l = paid ? b.bought.filter((y) => y.e.id === boughtOf(x.e.id)) : b.paid.filter((y) => boughtOf(y.e.id) === x.e.id); return !l.length ? '' : paid ? `, for ${l[0].e.n.trim()}` : `. ${inr(l.reduce((t, y) => t + y.e.a, 0))} paid on ${dayLabel(l[0].day)}` }
  const row = (x: Bought, paid?: boolean) => <div className="li" key={x.e.id}><div>{x.e.n}<small>{paid ? 'Paid on ' : ''}{dayLabel(x.day)}{pair(x, paid)}</small></div><span className="num">{inr(paid ? -x.e.a : x.e.a)}</span></div>
  return (
    <details className="cbill">
      <summary><Bank card={b.card.name} type={b.card.type} /><span><b>{b.card.name}</b><small>Due {dayLabel(b.due)}</small><small>{b.statement ? (b.left ? 'From your statement' : 'Paid') : open ? `So far. Spending until ${dayLabel(b.to)} is added.` : b.left ? 'Bill cycle closed' : 'Paid'}</small>{b.soon > 0 && <small>With {inr(b.soon)} still to come</small>}</span><b className="num">{inr(b.left)}</b><Icon n="r" /></summary>
      <div>
        <p className="muted small">Spent from {dayLabel(b.from)} to {dayLabel(b.to)}: {inr(b.spent)} in your sheet{b.statement && `. The bank's total to pay is ${inr(b.statement.total)}`}</p>
        {b.planned.map((p) => { const key = p.id + p.day, inside = <><div>{p.n}<small>{p.emi ? 'EMI' : 'Recurring'} on {dayLabel(p.day)}, not in your expenses yet</small></div><span className="num">{inr(p.a)}</span></>; return hidden.has(p.emi ? 'emi' : 'recurring') ? <div className="li" key={key}>{inside}</div> : <Link className="li soon" to={p.emi ? '/emi' : '/recurring'} key={key}>{inside}</Link> })}{b.paid.map((x) => row(x, true))}{b.bought.map((x) => row(x))}
        <div className="act">{b.statement && <StatementLink s={b.statement} />}<button className="btn gap" onClick={() => item('card', b.card.name)}>Change dates or limit</button></div>
      </div>
    </details>
  )
}

/** Without a month, it says when the next payment is. */
function Line({ b, month }: { b: Bill; month?: string }) {
  const { open, hidden } = useView(), navigate = useNavigate(), turn = month ? turnIn(b, month) : nextTurn(b, todayKey()), left = turn === null ? 0 : b.times - turn
  const inside = <>
      <span><b>{b.n}</b><small>{turn === null ? 'All paid' : `${month ? 'Due' : 'Next due'} on ${dayLabel(dayOf(b, turn))}`}</small>
        <small>{b.kind}, {b.times ? `${left === 1 ? 'last payment' : left ? `${left} payments left` : `${b.times} payments`}` : everyLabel(b.every).toLowerCase()}</small></span>
      <b className="num">{inr(b.a)}</b>
  </>
  // An EMI is changed on its own page, so there is nowhere to go while that is hidden.
  if (isEmi(b) && hidden.has('emi')) return <div className="li bill">{inside}</div>
  return <button className="li bill" onClick={() => (isEmi(b) ? void navigate({ to: '/emi' }) : open((c) => <BillForm bill={b} close={c} />))}>{inside}</button>
}
