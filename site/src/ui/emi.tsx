import { useState } from 'react'
import { addMonths, dayOf, turnIn } from '../lib/bills'
import { CREDIT, hasDates } from '../lib/cards'
import { costOf, EMI_TAG, endOf, partsOf, rateOf, scheduleOf, usual, type Emi, type EmiStart } from '../lib/emi'
import { inr, parseAmount, todayKey } from '../lib/format'
import { same, type Bill, type Cost } from '../lib/types'
import { NO_SHEET, thisMonth, useSheetYear } from './bills'
import { Seg } from './bits'
import { useView } from './context'
import { jobs, useBills, useCards } from './data'
import { EntryForm, Form, useFocus } from './forms'
import { dayLabel, monthLabel } from './owe-fields'

/** Every EMI with its payments, whichever year is on screen. */
export function useEmis() {
  const q = useBills(), { ready, emis, error, retry } = useCards()
  return { ready: !!q.data && ready, emis, error: q.data ? error : (q.error ?? error), retry: () => { if (q.error) void q.refetch(); retry() } }
}

const cents = (n: number) => Math.round(n * 100) / 100
/** What the loan costs on top of what was borrowed. */
export function CostLines({ cost }: { cost: Cost }) {
  const t = costOf(cost), line = (label: string, a: number, small?: string) => <div className="li"><div>{label}{small && <small>{small}</small>}</div><span className="num">{inr(a)}</span></div>
  return <div className="costlines">{line('Loan', cost.loan)}{line('Interest', t.interest, `${cost.rate}% a month`)}{t.gst > 0 && line('GST on interest', t.gst, `${cost.gst}%`)}{t.fee > 0 && line('Processing fee', t.fee, cost.gst ? 'With GST, charged once' : 'Charged once')}<div className="li"><div><b>You pay in all</b></div><b className="num">{inr(t.all)}</b></div><div className="li"><div><b>More than you borrowed</b></div><b className="num">{inr(t.extra)}</b></div></div>
}

const SOME = '?' // a credit card, from before EMIs kept which one
/** Adds an EMI, or changes it. start is what a PDF said, together with what was already saved. */
export function EmiForm({ emi, start, added, close }: { emi?: Emi; start?: EmiStart; added?: (id: string) => void; close: () => void }) {
  const { book, save, toast, hidden } = useView(), year = useSheetYear(), focus = useFocus(!emi), b = emi?.b
  const [id] = useState(() => b?.id ?? crypto.randomUUID())
  const was = { day: emi?.next?.day ?? (b && dayOf(b, Math.max(0, b.times - 1))) ?? '', left: emi ? String(emi.left) : '', total: b?.times ? String(b.times) : '' }
  const plan = b?.times ? undefined : start // a saved EMI keeps its months, as some can be paid already
  const [a, setA] = useState(start?.a ?? (b ? String(b.a) : '')), [n, setN] = useState(b?.n ?? start?.n ?? ''), [day, setDay] = useState(plan?.day || (b ? was.day : start ? '' : `${addMonths(thisMonth(), 1)}-01`))
  const [left, setLeft] = useState(plan?.left || was.left), [total, setTotal] = useState(plan?.total || was.total), [via, setVia] = useState(b ? (b.via || (b.card ? start?.via || SOME : '')) : (start?.via ?? '')), [error, setError] = useState('')
  // What it costs. The bank's own schedule is kept until something it depends on is changed.
  const c = b?.cost, saved = { loan: c ? String(c.loan) : '', rate: c ? String(c.rate) : '', gst: c ? String(c.gst) : '', fee: c?.fee ? String(c.fee) : '' }, shown = start ? { loan: start.loan, rate: start.rate, gst: start.gst, fee: start.fee } : saved
  const [loan, setLoan] = useState(shown.loan), [rate, setRate] = useState(shown.rate), [per, setPer] = useState('month'), [gst, setGst] = useState(shown.gst), [fee, setFee] = useState(shown.fee)
  const wasA = start?.a ?? (b ? String(b.a) : ''), bank = start?.pays.length ? start : c && shown.loan === saved.loan && shown.rate === saved.rate && wasA === String(b.a) ? c : undefined
  const news = b && start ? [wasA !== String(b.a) && 'monthly amount', shown.loan !== saved.loan && 'loan amount', shown.rate !== saved.rate && 'interest', shown.gst !== saved.gst && 'GST', shown.fee !== saved.fee && 'processing fee', start.pays.length === b.times && start.pays.length > 0 && start.pays.some((x, i) => x !== c?.pays[i] || start.interest[i] !== c.interest[i]) && 'repayment schedule'].filter(Boolean) : []
  const other = b && start && !plan && start.total && start.total !== was.total ? start.total : ''
  const costs = (n: number): Cost | string | undefined => {
    if (!loan.trim()) return rate.trim() || fee.trim() ? 'Enter the loan amount too, or clear the interest and the fee.' : undefined
    const num = (v: string) => (v.trim() ? parseAmount(v.replace('%', '')) : 0), sumOf = cents(num(loan)), tax = num(gst), once = cents(num(fee))
    if (!(sumOf > 0)) return 'Enter the loan amount.'
    if (!(num(rate) >= 0 && num(rate) <= 100) || !(tax >= 0 && tax <= 100) || !(once >= 0)) return 'Check the interest, the GST and the fee.'
    const same = bank && bank.pays.length === n && a === wasA && loan === shown.loan && rate === shown.rate && per === 'month'
    const part = rate.trim() ? Math.round((per === 'year' ? num(rate) / 12 : num(rate)) * 1e4) / 1e4 : rateOf(sumOf, amount, n), made = same ? bank : scheduleOf(sumOf, part, amount, n)
    return made ? { loan: sumOf, rate: part, gst: tax, fee: once, pays: made.pays, interest: made.interest } : 'The loan, the interest, the monthly amount and the months do not fit together. Check them, or leave the interest empty to work it out.'
  }
  const credit = book.cards.filter((c) => c.type === CREDIT), names = [...new Set([...credit.map((c) => c.name), ...(b?.via ? [b.via] : [])])], card = credit.find((c) => c.name === via)
  const field = (f: (v: string) => void) => (e: { target: { value: string } }) => { f(e.target.value); setError('') }
  const amount = Math.round(parseAmount(a) * 100) / 100, some = Number(left), all = total.trim() ? Number(total) : some
  const planned = Number.isInteger(all) && all > 0 && all <= 480 && amount > 0 ? costs(all) : undefined, cost = typeof planned === 'object' ? planned : undefined
  const fits = amount > 0 && !!day && Number.isInteger(some) && some > 0
  const leftToPay = (cost?: Cost) => cents(Array.from({ length: some }, (_, i) => usual({ year: 0, id: '', kind: 'EMI', n: '', a: amount, start: '', every: 1, times: all, card: !!via, cost }, all - some + i)).reduce((t, x) => t + x, 0))
  const submit = () => {
    if (!n.trim()) return setError('Enter a name.')
    if (!(amount > 0)) return setError('Enter an amount above 0.')
    if (!day) return setError('Choose the next due date.')
    // Without a change to its months, everything stays where it was, also for one that is finished.
    const keep = b && day === was.day && left === was.left && total === was.total
    if (!keep) {
      if (!(Number.isInteger(some) && some >= 1 && some <= 480)) return setError('Enter how many months are left, from 1 to 480.')
      if (!(Number.isInteger(all) && all <= 480)) return setError('Enter the number of months in all, up to 480.')
      if (all < some) return setError('The months in all cannot be fewer than the months left.')
    }
    const spent = costs(keep ? b.times : all)
    if (typeof spent === 'string') return setError(spent)
    if (!b && !year) return setError(NO_SHEET)
    // The 31st stays the 31st, even when the next payment is in a shorter month.
    const every = b?.every ?? 1, on = b && day === was.day ? b.start.slice(8) : day.slice(8), first = addMonths(day, -(all - some) * every)
    const start = keep ? b.start : `${first}-${on}`, safe = keep ? start : dayOf({ year: 0, id: '', kind: 'EMI', n: '', a: 0, start, every: 1, times: 0 }, 0)
    close()
    save(jobs.bill({ year: b?.year ?? year, id, kind: 'EMI', n: n.trim(), a: amount, start: safe, every, times: keep ? b.times : all, card: !!via, via: via === SOME ? '' : via, tag: b?.tag ?? '', ...(spent ? { cost: spent } : {}) }))
    added?.(id)
    toast(b ? 'Changes saved' : `${n.trim()} added`)
  }
  const remove = () => {
    close()
    save(jobs.dropBill(b!))
    toast(`Removed ${b!.n}. Its payments stay in your expenses.`, () => save(jobs.bill(b!)))
  }
  return (
    <Form title={b ? 'Edit EMI' : 'Add an EMI'} onSubmit={submit} close={close} error={error}
      buttons={<>{b && <button type="button" className="btn danger" onClick={remove}>Remove</button>}<button className="btn primary">{b ? 'Save changes' : 'Add EMI'}</button></>}>
      {start && !b && <p className="muted small">This is what the AI read. Compare it with your PDF, and fill in what is missing.</p>}
      {start && b && <p className="muted small">{news.length ? `New from the PDF: ${news.join(', ')}. Compare it with your PDF before you save.` : 'The PDF has nothing new for this EMI.'}</p>}
      {other && <p className="small warn">The PDF says {other} months in all, and this EMI has {was.total}. Check that it is about the same EMI, and change the months if they are wrong.</p>}
      <label><span>About how much each month</span><div className="amt">₹<input ref={focus} name="a" inputMode="decimal" autoComplete="off" placeholder="0" value={a} onChange={field(setA)} /></div></label>
      <div className="g2">
        <label><span>Name</span><input className="field" name="n" autoComplete="off" maxLength={200} value={n} onChange={field(setN)} /></label>
        <label><span>Next due date</span><input className="field" type="date" name="day" min="2000-01-01" max="2100-12-31" value={day} onChange={field(setDay)} /></label>
      </div>
      <div className="g2">
        <label><span>Months left to pay</span><input className="field" name="left" inputMode="numeric" autoComplete="off" placeholder="8" value={left} onChange={field(setLeft)} /></label>
        <label><span>Months in all</span><input className="field" name="total" inputMode="numeric" autoComplete="off" placeholder={left || '12'} value={total} onChange={field(setTotal)} /></label>
      </div>
      <label><span>Paid from</span><select className="field" name="via" value={via} onChange={field(setVia)}><option value="">Bank account or UPI</option>{via === SOME && <option value={SOME}>A credit card</option>}{names.map((x) => <option key={x}>{x}</option>)}</select></label>
      {!!via && !hidden.has('forecast') && <p className="muted small">{via === SOME ? 'Choose which card, so Card forecast can add it to the right bill.' : card && !hasDates(card) ? `Set the bill cycle of ${via} in Settings, so Card forecast can add this to the right bill.` : `Card forecast adds each month to the ${via} bill.`} If the full price is already in your expenses, the months are counted on top of it.</p>}
      <details className="costs" open={!!loan || undefined}>
        <summary>Interest and charges</summary>
        <div className="stack">
        <div className="g2">
          <label><span>Loan amount</span><input className="field" name="loan" inputMode="decimal" autoComplete="off" placeholder="29,544" value={loan} onChange={field(setLoan)} /></label>
          <label><span>Processing fee</span><input className="field" name="fee" inputMode="decimal" autoComplete="off" placeholder="0" value={fee} onChange={field(setFee)} /></label>
        </div>
        <div className="g3">
          <label><span>Interest in %</span><input className="field" name="rate" inputMode="decimal" autoComplete="off" placeholder="Work it out" value={rate} onChange={field(setRate)} /></label>
          <label><span>Interest is for</span><select className="field" name="per" value={per} onChange={field(setPer)}><option value="month">A month</option><option value="year">A year</option></select></label>
          <label><span>GST on it in %</span><input className="field" name="gst" inputMode="decimal" autoComplete="off" placeholder={via ? '18' : '0'} value={gst} onChange={field(setGst)} /></label>
        </div>
        <p className="muted small">Credit cards usually add 18% GST on the interest. Enter the monthly amount and the fee without GST.</p>
        {typeof planned === 'string' ? <p className="small warn">{planned}</p> : cost && <CostLines cost={cost} />}
        </div>
      </details>
      {fits && <p className="coming num" role="status">About {inr(leftToPay(cost))} left to pay<small>{some === 1 ? 'One payment' : `${some} payments`}, the last in {monthLabel(addMonths(day, (some - 1) * (b?.every ?? 1)))}</small></p>}
    </Form>
  )
}

/** Opens the expense form for one month of an EMI, filled in except for the exact amount. One on a card is dated the day the bank charges it, so it stays on the right bill. */
export function usePay() {
  const { book, open, toast } = useView()
  return (emi: Emi, month: string) => {
    const { b, turns } = emi, due = turns.find((t) => t.month === month)!, late = month < thisMonth(), date = late || b.via ? due.day : todayKey(), y = Number(date.slice(0, 4))
    if (!book.years.includes(y)) return toast(`Link a sheet for ${y} in Settings first, so the expense has a place to go.`)
    // The same card or account as last time.
    const last = turns.findLast((t) => t.paid.length)?.paid.at(-1)?.e.card, from = [b.via, last].find((x) => x && book.cards.some((c) => c.name === x))
    open((c) => <EntryForm kind="ex" year={y} fill={{ n: b.n, a: due.a, date, card: from, tag: book.tags.find((t) => same(t, EMI_TAG)) ?? EMI_TAG, pays: { b, month } }} close={c} />)
  }
}

/** Opens the expense form for the payment that closes an EMI before its last month. The bank usually takes it from an account, also for an EMI on a card. */
export function useClose() {
  const { book, open, toast } = useView()
  return (emi: Emi) => {
    const date = todayKey(), y = Number(date.slice(0, 4)), last = emi.turns.findLast((t) => t.paid.length)?.paid.at(-1)?.e.card
    if (!book.years.includes(y)) return toast(`Link a sheet for ${y} in Settings first, so the expense has a place to go.`)
    open((c) => <EntryForm kind="ex" year={y} fill={{ n: emi.b.n, date, card: !emi.b.via && book.cards.some((x) => x.name === last) ? last : undefined, tag: book.tags.find((t) => same(t, EMI_TAG)) ?? EMI_TAG, ends: emi }} close={c} />)
  }
}
/** Which EMI an expense is for, and whether it is a month of it or closes it. */
export interface For { id: string; close: boolean }
export function ForEmi({ value, emis, onChange }: { value: For; emis: Emi[]; onChange: (v: For) => void }) {
  return <>
    <label><span>Which EMI?</span><select className="field" name="emi" value={value.id} onChange={(e) => onChange({ ...value, id: e.target.value })}>{emis.map(({ b }) => <option key={b.id} value={b.id}>{b.n}{b.via ? `, on ${b.via}` : ''}</option>)}</select></label>
    <Seg<'month' | 'close'> value={value.close ? 'close' : 'month'} options={[['month', 'Monthly payment'], ['close', 'Closes it early']]} onChange={(v) => onChange({ ...value, close: v === 'close' })} />
  </>
}
/** Asks about a payment that is as large as everything still open. */
export const AskClosed = ({ n, a, day, onYes }: { n: string; a: number; day?: string; onYes: () => void }) => <div className="coming" role="status">Did this close {n}?<small>{inr(a)}{day ? `, paid on ${dayLabel(day)},` : ''} is about everything that was left. It counts as one monthly payment now, so the later months are still expected.</small><button type="button" className="btn" style={{ marginTop: 10 }} onClick={onYes}>Yes, it closed</button></div>
/** Under the payment that closes an EMI. */
export function EndNote({ emi, day }: { emi: Emi; day: string }) {
  const { turn, open } = endOf(emi, day), { via, n } = emi.b
  return <p className="coming">Closes {n}. No payments after {monthLabel(turn.month)}.<small>Enter the exact amount you paid the bank to close it. A foreclosure charge goes in its own field.{open ? ` About ${inr(open)} of the loan is still open.` : ''}</small>{via && <small>Choose {via} below only if the bank puts this amount on that card's bill.</small>}</p>
}

/** ₹351 interest and ₹63.18 GST */
export function partsText(b: Bill, i: number) {
  const p = partsOf(b, i)
  return p && `${inr(p.interest)} interest${b.cost!.gst > 0 ? ` and ${inr(p.gst)} GST` : ''}${p.fee ? `, and ${inr(p.fee)} processing fee` : ''}`
}
/** 5 of 12 */
export const placeOf = (b: Bill, month: string) => { const at = Array.from({ length: b.times || 600 }, (_, i) => i).find((i) => dayOf(b, i).startsWith(month)) ?? 0; return b.times ? `${at + 1} of ${b.times}` : `${at + 1}` }
/** Under an expense that pays an EMI. */
export const PaysNote = ({ b, month }: { b: Bill; month: string }) => <p className="coming">Payment {placeOf(b, month)} of {b.n}<small>Due on {dayLabel(dayOf(b, Array.from({ length: b.times || 600 }, (_, i) => i).find((i) => dayOf(b, i).startsWith(month)) ?? 0))}. Enter the exact amount you paid.</small>{b.cost && <small>With {partsText(b, turnIn(b, month))}</small>}</p>
