import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { hasDates, named, type Bought } from '../lib/cards'
import { inr, parseAmount } from '../lib/format'
import { check, gap, type Pair } from '../lib/statement'
import { same, type Statement, type StatementInput, type StatementLine, type StatementRead } from '../lib/types'
import { Panel } from './bits'
import { useView } from './context'
import { explain, jobs, useCards } from './data'
import { EntryForm, nth } from './forms'
import { Icon } from './Icon'
import { dayLabel } from './owe-fields'
import { CheckBones } from './skeleton'

const key = (d: Date) => d.toISOString().slice(0, 10)
/** The billing period is the month up to the bill date, if the statement does not say. */
const monthBefore = (day: string) => { const d = new Date(day + 'T00:00Z'), on = d.getUTCDate(); d.setUTCDate(0); d.setUTCDate(Math.min(on, d.getUTCDate())); d.setUTCDate(d.getUTCDate() + 1); return key(d) }

/** What the AI read, to look over before it is saved. */
export function NewStatement({ read, back, done }: { read: StatementRead; back: () => void; done: (id: string) => void }) {
  const { book, save, toast } = useView(), { credit } = useCards()
  const [id] = useState(() => crypto.randomUUID())
  const [card, setCard] = useState(() => named(credit, read.card)?.name ?? '')
  const [made, setMade] = useState(read.made), [due, setDue] = useState(read.due), [total, setTotal] = useState(read.total === null ? '' : String(read.total)), [error, setError] = useState('')
  const typed = total.trim(), sum = typed.startsWith('-') ? -parseAmount(typed.slice(1)) : parseAmount(typed), ready = !!card && !!made && !!due && !Number.isNaN(sum)
  const to = read.to || made, s: StatementInput = { ...read, id, card, made, due, total: Math.round(sum * 100) / 100, to, from: read.from || (to && monthBefore(to)), lines: read.lines.map((l) => ({ ...l, day: l.day || made })) }
  const keep = () => {
    if (!card) return setError('Choose the card this statement is for.')
    if (!made || !due) return setError('Fill in the bill date and the due date.')
    if (Number.isNaN(sum)) return setError('Enter the total to pay.')
    const y = Number(made.slice(0, 4)), year = book.years.includes(y) ? y : (book.years.at(-1) ?? 0)
    if (!year) return setError('Link a sheet in Settings first, so this has a place to go.')
    save(jobs.statement({ ...s, year }))
    toast(`Saved the ${card} statement`)
    done(id)
  }
  const field = (f: (v: string) => void) => (e: { target: { value: string } }) => { f(e.target.value); setError('') }
  return <>
    <section className="panel read">
      <h2>What the AI read</h2><p className="muted">Compare this with your statement and correct it if needed. Nothing is saved yet.</p>
      <div className="g2 gap">
        <label><span>Card</span><select className="field" value={card} onChange={field(setCard)}><option value="">Choose card</option>{credit.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
        <label><span>Total to pay</span><input className="field" inputMode="decimal" autoComplete="off" value={total} onChange={field(setTotal)} /></label>
        <label><span>Bill date</span><input className="field" type="date" value={made} onChange={field(setMade)} /></label>
        <label><span>Due date</span><input className="field" type="date" value={due} onChange={field(setDue)} /></label>
      </div>
      <p className="err" role="alert">{error}</p>
      <div className="act gap"><button className="btn" onClick={back}>Back to the PDF</button><button className="btn primary" onClick={keep}>Save to sheet</button></div>
    </section>
    {ready ? <Result s={s} /> : <section className="panel"><p className="muted">Choose the card and fill in the dates and the total to compare it with your expenses.</p></section>}
  </>
}

/** A saved statement, compared with the sheet as it is now. */
export function StatementCheck({ s }: { s: Statement }) {
  const { save, toast } = useView()
  return <><Result s={s} /><button className="btn danger gap" onClick={() => { save(jobs.dropStatement(s)); toast(`Removed the ${s.card} statement`, () => save(jobs.statement(s))) }}>Remove this statement</button></>
}

function Result({ s }: { s: StatementInput }) {
  const { open, item } = useView(), { ready, books, credit, error, retry } = useCards()
  if (!ready) return error ? <section className="panel"><div className="empty"><p className="muted">{explain(error)}</p><button className="btn" onClick={retry}>Try again</button></div></section> : <CheckBones />
  const c = check(s, books), left = gap(s), diff = Math.round((c.bank - c.sheet) * 100) / 100, card = credit.find((x) => same(x.name, s.card)), on = Number(s.made.slice(8)), own = card && hasDates(card) && card.bill !== on && !(card.bill > on && on >= 28) ? card.bill : 0
  // Expenses are compared with the sheets that are open: this year's, and last year's until April.
  const missingYears = [...new Set([s.from, s.to].map((d) => Number(d.slice(0, 4))))].filter((y) => !books.some((b) => b.year === y && !b.missing))
  const add = (l: StatementLine) => open((x) => <EntryForm kind="ex" year={Number(l.day.slice(0, 4))} fill={{ n: l.n, a: l.a, date: l.day, card: s.card }} close={x} />)
  const change = (o: Bought) => open((x) => <EntryForm kind="ex" year={Number(o.day.slice(0, 4))} entry={o.e} close={x} />)
  const line = (l: StatementLine, i: number) => <div className="li" key={i}><div>{l.n}<small>{dayLabel(l.day)}</small></div><span className="num">{inr(l.kind === 'refund' || l.kind === 'payment' ? -l.a : l.a)}</span></div>
  const pair = ({ line: l, own: o }: Pair, i: number) => <button className="li bill" key={i} onClick={() => change(o)}><span><b>{o.e.n}</b><small>{dayLabel(o.day)}</small><small>On the statement: {l.n}, {inr(l.a)}</small></span><b className="num">{inr(o.e.a)}</b><Icon n="r" /></button>
  const back = s.lines.filter((l) => l.kind === 'refund' || l.kind === 'payment'), clean = !c.missing.length && !c.extra.length && !c.off.length
  const refunds = back.length > 0 && <details className="panel more late"><summary><span>Payments and refunds</span><span className="num muted">{inr(c.paid + c.refunds)}</span><Icon n="r" /></summary><div>{back.map(line)}</div></details>
  return <div className="lanes duo"><div>
    <section className="panel">
      <p className="muted">{s.card}, to pay by {dayLabel(s.due)}</p><p className="answer num">{inr(s.total)}</p>
      <div className="sumup">
        <div className="li"><div><b>Spent on the statement</b><small>{dayLabel(s.from)} to {dayLabel(s.to)}, with charges</small></div><b className="num">{inr(c.bank)}</b></div>
        <div className="li"><div><b>Spent in your sheet</b></div><b className="num">{inr(c.sheet)}</b></div>
        <div className="li"><div><b>Difference</b><small>{diff > 0 ? 'The statement has more than your sheet' : diff < 0 ? 'Your sheet has more than the statement' : clean ? 'Everything matches' : 'The totals are equal, but some lines are not'}</small></div><b className="num">{inr(Math.abs(diff))}</b></div>
        {s.minimum !== null && <div className="li"><div><b>Minimum to pay</b></div><b className="num">{inr(s.minimum)}</b></div>}
      </div>
      {left === null ? <p className="muted small gap">The previous balance could not be read, so the lines could not be checked against the total. Compare a few with your statement.</p>
        : Math.abs(left) > 1 && <p className="small warn gap">The lines that were read are {inr(Math.abs(left))} away from the total to pay. A line may be missing or wrong, so compare them with your statement.</p>}
      {own > 0 && <p className="small muted gap">This bill was made on the {nth(on)}, but the card's bill cycle is set to the {nth(own)}. <button className="link" onClick={() => item('card', card!.name)}>Change it</button></p>}
      {missingYears.length > 0 && <p className="small muted gap">Expenses from {missingYears.join(' and ')} are not compared, because that sheet is not open here.</p>}
    </section>
    {refunds}
    </div><div>
    {c.missing.length > 0 && <Panel title="Not in your sheet" side={<span className="small muted num">{inr(c.missing.reduce((t, l) => t + l.a, 0))}</span>}>
      <p className="muted small">On the statement, but not among this card's expenses.</p>
      {c.missing.map((l, i) => <div className="li" key={i}><div>{l.n}<small>{dayLabel(l.day)}{l.kind === 'fee' ? ', charge' : ''}</small></div><span className="num">{inr(l.a)}</span><button className="btn" aria-label={`Add ${l.n}`} onClick={() => add(l)}>Add</button></div>)}
    </Panel>}
    {c.off.length > 0 && <Panel title="Different amount">{c.off.map(pair)}</Panel>}
    {c.extra.length > 0 && <Panel title="Not on the statement" side={<span className="small muted num">{inr(c.extra.reduce((t, o) => t + o.e.a, 0))}</span>}>
      <p className="muted small">In your sheet with this card. It may be on the next bill, or paid another way.</p>
      {c.extra.map((o) => <button className="li bill" key={o.e.id} onClick={() => change(o)}><span><b>{o.e.n}</b><small>{dayLabel(o.day)}</small></span><b className="num">{inr(o.e.a)}</b><Icon n="r" /></button>)}
    </Panel>}
    {c.same.length > 0 && <details className="panel more"><summary><span>Matching</span><span className="num muted">{c.same.length}</span><Icon n="r" /></summary><div>{c.same.map(pair)}</div></details>}
  </div></div>
}

export const StatementLink = ({ s }: { s: Statement }) => <Link className="btn gap" to="/statement" search={{ id: s.id }}>Check the statement</Link>
