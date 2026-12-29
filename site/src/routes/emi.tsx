import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { addMonths } from '../lib/bills'
import { mayClose, partsOf, type Emi, type Turn } from '../lib/emi'
import { inr, todayKey } from '../lib/format'
import { thisMonth } from '../ui/bills'
import { Panel } from '../ui/bits'
import { useView } from '../ui/context'
import { explain } from '../ui/data'
import { AskClosed, CostLines, EmiForm, partsText, useClose, useEmis, usePay } from '../ui/emi'
import { EntryForm } from '../ui/forms'
import { Head } from '../ui/Head'
import { Icon } from '../ui/Icon'
import { dayLabel, monthLabel } from '../ui/owe-fields'
import { RecurringBones } from '../ui/skeleton'

export const Route = createFileRoute('/emi')({ component: Emis, head: () => ({ meta: [{ title: 'EMI | Financial Tracker' }] }) })

const add = (l: number[]) => Math.round(l.reduce((t, x) => t + x, 0) * 100) / 100
const cents = (n: number) => Math.round(n * 100) / 100
/** Every EMI: what to pay this month, how many months are left, and when it ends. */
function Emis() {
  const { open } = useView(), { ready, emis, error, retry } = useEmis(), pay = usePay(), [month, setMonth] = useState('')
  const form = () => open((c) => <EmiForm close={c} />)
  const head = <Head title="EMI" period={false} action={<><Link className="btn" to="/emi-pdf" aria-label="PDF: read an EMI from a PDF">PDF</Link><button className="btn primary add" onClick={form}>Add</button></>} />
  if (!ready) return <>{head}{error ? <section className="panel"><div className="empty"><p className="muted">{explain(error)}</p><button className="btn" onClick={retry}>Try again</button></div></section> : <RecurringBones />}</>
  if (!emis.length) return <>{head}<section className="panel"><div className="empty"><h2>Which EMIs do you pay?</h2><p className="muted">Choose the PDF of your loan or EMI, and the AI fills in the amount and the months left. Or enter them yourself.</p><div className="act"><Link className="btn" to="/emi-pdf">Choose a PDF</Link><button className="btn" onClick={form}>Add an EMI</button></div></div></section></>

  const here = thisMonth(), live = emis.filter((e) => e.left), done = emis.filter((e) => !e.left)
  const inMonth = (x: string) => emis.flatMap((e) => { const t = e.turns.find((q) => q.month === x); return t ? [{ e, t }] : [] }), sum = (x: string) => add(inMonth(x).map((q) => q.t.a))
  const next = addMonths(here, 1), shown = month || (inMonth(here).length ? here : next), list = inMonth(shown), unpaid = list.filter((q) => !q.t.paid.length)
  const charges = live.flatMap((e) => e.turns.flatMap((t, i) => (e.b.cost && t.month >= here && !t.paid.length ? [partsOf(e.b, i)!] : []))), interest = add(charges.map((c) => c.interest)), gst = add(charges.map((c) => c.gst))
  const last = live.reduce((t, e) => (e.ends > t ? e.ends : t), here), months = Array.from({ length: 24 }, (_, i) => addMonths(here, i)).filter((x) => x <= last)
  return (
    <div className="cast">
      {head}
      <div className="lanes duo">
        <div>
          <section className="panel">
            <p className="muted">EMIs in {monthLabel(shown)}</p><p className="answer num">{inr(sum(shown))}</p>
            <div className="sumup">
              <div className="li"><div><b>Still to pay in {monthLabel(shown)}</b><small>{unpaid.length ? unpaid.map((q) => q.e.b.n).join(', ') : 'All paid'}</small></div><b className="num">{inr(add(unpaid.map((q) => q.t.a)))}</b></div>
              <div className="li"><div><b>Left to pay in all</b><small>{live.length ? `About, until ${monthLabel(last)}` : 'Every EMI is paid'}</small></div><b className="num">{inr(add(live.map((e) => e.owing)))}</b></div>
              {charges.length > 0 && <><div className="li"><div><b>Interest in it</b><small>Still to come</small></div><b className="num">{inr(interest)}</b></div><div className="li"><div><b>GST in it</b><small>On that interest</small></div><b className="num">{inr(gst)}</b></div></>}
            </div>
          </section>
          {months.length > 0 && live.length > 0 && <Panel className="late" title="Month by month">
            {months.map((x) => <button key={x} className="li ahead" aria-pressed={x === shown} onClick={() => { setMonth(x); scrollTo({ top: 0 }) }}><span><b>{monthLabel(x)}</b><small>{inMonth(x).map((q) => q.e.b.n).join(', ') || 'Nothing to pay'}</small></span><b className="num">{inr(sum(x))}</b></button>)}
          </Panel>}
        </div>
        <div>
          {list.length > 0 && <Panel title={`To pay in ${monthLabel(shown)}`}>
            {list.map(({ e, t }) => <div className="li" key={e.b.id}><div><b>{e.b.n}</b><small>{t.paid.length ? `Paid on ${dayLabel(t.paid[0].day)}` : `Due on ${dayLabel(t.day)}${e.b.via ? `, on ${e.b.via}` : ''}`}</small>{e.b.cost && <small>{t.paid.length ? 'Planned with' : 'With'} {partsText(e.b, e.turns.indexOf(t))}</small>}</div><b className="num">{inr(t.a)}</b>{!t.paid.length && <button className="btn" aria-label={`Pay ${e.b.n} for ${monthLabel(t.month)}`} onClick={() => pay(e, t.month)}>Pay</button>}</div>)}
          </Panel>}
          <Panel title="Your EMIs" side={<span className="small muted">{live.length} running</span>}>
            {!live.length && <p className="muted">Every EMI is paid.</p>}
            {live.map((e) => <One key={e.b.id} e={e} />)}
          </Panel>
          {done.length > 0 && <Panel title="Finished">{done.map((e) => <One key={e.b.id} e={e} />)}</Panel>}
        </div>
      </div>
    </div>
  )
}

/** One EMI. Opening it lists its months. */
function One({ e }: { e: Emi }) {
  const { open } = useView(), pay = usePay(), end = useClose(), { b, turns, left } = e, all = b.times, paid = all - left
  // One payment as large as the rest of the loan. Without the loan amount this is too much of a guess to ask here.
  const big = b.cost && left ? turns.find((t) => t.paid.length === 1 && mayClose(e, t.month, t.a)) : undefined
  return (
    <details className="cbill emi">
      <summary><span><b>{b.n}</b>{all > 0 && <span className="track" role="progressbar" aria-label={`${b.n} paid`} aria-valuemin={0} aria-valuemax={all} aria-valuenow={paid}><b style={{ width: (paid / all) * 100 + '%' }} /></span>}
        <small>{!all ? 'No last month set' : left ? `${paid} of ${all} months paid, ${left} to go until ${monthLabel(e.ends)}` : all === 1 ? 'Paid' : `All ${all} months paid`}</small>{all > 0 && left > 0 && <small>About {inr(e.owing)} still to pay{b.via ? `, on ${b.via}` : ''}</small>}{left > 0 && (b.cost && e.next ? <small>Next is {monthLabel(e.next.month)}, with {partsText(b, turns.indexOf(e.next))} in it</small> : !b.cost && <small className="warn">Interest and GST are not saved</small>)}</span><b className="num">{inr(e.next?.a ?? b.a)}</b><Icon n="r" /></summary>
      <div>
        <div className="act">{e.next && <button className="btn" onClick={() => pay(e, e.next!.month)}>Pay {monthLabel(e.next.month)}</button>}<button className="btn" onClick={() => open((c) => <EmiForm emi={e} close={c} />)}>Edit</button>{left > 0 && <button className="btn" aria-label={`Close ${b.n} early`} onClick={() => end(e)}>Close early</button>}<Link className="btn" to="/emi-pdf" search={{ id: b.id }} aria-label={`Add a PDF to ${b.n}`}>Add a PDF</Link></div>
        {big && <AskClosed n={b.n} a={big.a} day={big.paid[0].day} onYes={() => open((c) => <EntryForm kind="ex" year={Number(big.paid[0].day.slice(0, 4))} entry={big.paid[0].e} closes={b.id} close={c} />)} />}
        {b.cost ? <CostLines cost={b.cost} /> : left > 0 && <p className="muted small">To see the interest and the GST, select <b>Add a PDF</b>, or select <b>Edit</b> and fill in <b>Interest and charges</b>.</p>}
        {turns.map((t, i) => <Month key={t.month} e={e} t={t} n={i + 1} />)}
      </div>
    </details>
  )
}

function Month({ e, t, n }: { e: Emi; t: Turn; n: number }) {
  const { book, open } = useView(), pay = usePay(), today = todayKey(), late = !t.paid.length && t.day < today
  const c = e.b.cost, y = Number(t.day.slice(0, 4)), known = book.years.includes(y) && y >= Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 4 ? 1 : 0)
  return <div className="li"><div>{n}. {monthLabel(t.month)}<small>{t.paid.length ? `Paid on ${[...new Set(t.paid.map((p) => dayLabel(p.day)))].join(' and ')}` : t.month < thisMonth() ? (known ? 'Not in your expenses' : 'Before the expenses shown here') : `${late ? 'Was due' : 'Due'} on ${dayLabel(t.day)}`}</small>{c && <small>{t.paid.length && n < e.turns.length ? 'Planned: ' : ''}{inr(cents(c.pays[n - 1] - c.interest[n - 1]))} loan, {inr(c.interest[n - 1])} interest{c.gst > 0 && `, ${inr(cents((c.interest[n - 1] * c.gst) / 100))} GST`}</small>}</div>
    <span className="num">{t.paid.length ? '' : 'About '}{inr(t.a)}</span>{late && known && <button className="btn" aria-label={`Add the ${monthLabel(t.month)} payment of ${e.b.n}`} onClick={() => pay(e, t.month)}>Add</button>}
    {t.paid.length === 1 && <button className="btn" aria-label={`Change the ${monthLabel(t.month)} payment of ${e.b.n}`} onClick={() => open((c) => <EntryForm kind="ex" year={Number(t.paid[0].day.slice(0, 4))} entry={t.paid[0].e} close={c} />)}>Edit</button>}</div>
}
