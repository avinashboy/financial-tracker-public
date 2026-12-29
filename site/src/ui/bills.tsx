import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { addMonths, ahead, billsIn, billTags, dayOf, isSalary, nextTurn, salaryOf, total, totalAhead } from '../lib/bills'
import { CREDIT, hasDates } from '../lib/cards'
import { amountIn, isEmi } from '../lib/emi'
import { inr, mon, parseAmount, today, todayKey } from '../lib/format'
import { BILL_KINDS, EVERY, EVERY_MAX, same, type Bill, type BillKind } from '../lib/types'
import { CardOptions } from './bank'
import { Options } from './bits'
import { useView } from './context'
import { jobs, useBills, useCards } from './data'
import { Form, useFocus } from './forms'
import { dayLabel, monthKey, monthLabel } from './owe-fields'
import { StripBones } from './skeleton'

export const thisMonth = () => { const now = today(); return monthKey(now.y, now.m) }
export const everyLabel = (n: number) => (n === 1 ? 'Every month' : n === 12 ? 'Every year' : `Every ${n} months`)
const cents = (n: number) => Math.round(n * 100) / 100

/** Everything the forecast is made of, whichever year is on screen. */
export function useForecast() {
  const q = useBills(), { ready, books, credit, made, emis, error, retry } = useCards(), bills = q.data
  if (!bills || !ready) return { ready: false, error: q.error ?? error, retry: () => { if (q.error) void q.refetch(); retry() } } as const
  const salary = salaryOf(bills, books)
  /** What has to be paid in a month, and what is left of the salary. */
  const look = (month: string) => {
    const cards = made.filter((b) => b.due.startsWith(month)), other = billsIn(bills, month).map((b) => (isEmi(b) ? { ...b, a: amountIn(emis, b, month) } : b)), pay = cents(cards.reduce((t, b) => t + b.left, 0)), rest = cents(total(other))
    return { cards, other, pay, rest, left: cents((salary?.a ?? 0) - pay - rest) }
  }
  return { ready: true, bills, salary, look, made, unset: credit.filter((c) => !hasDates(c) || !c.max), dated: credit.filter(hasDates) } as const
}

/** The sheet a new item goes in: this year's, or the latest one. */
export function useSheetYear() {
  const { book } = useView(), { y } = today()
  return book.years.includes(y) ? y : (book.years.at(-1) ?? 0)
}
export const NO_SHEET = 'Link a sheet in Settings first, so this has a place to go.'

/** Offered next to the recurring tags you already use. */
const TAG_IDEAS = ['Internet', 'Learning', 'Music and video', 'Phone', 'Website']
const OWN = 'own' // a number of months that is not in the list
const fits = (n: number) => Number.isInteger(n) && n >= 1 && n <= EVERY_MAX
const NEW_TAG = '+'.repeat(41) // longer than a tag can be, so it is never one of yours

/** Adds a payment, or changes it. The form always shows the next payment, not where it began. EMIs have their own form. */
export function BillForm({ bill, start, close }: { bill?: Bill; /** What a new one is filled in with. */ start?: { n: string; kind: BillKind; every: number; tag: string }; close: () => void }) {
  const { book, save, toast, hidden } = useView(), year = useSheetYear(), focus = useFocus(!bill)
  const done = bill ? (nextTurn(bill, todayKey()) ?? 0) : 0, shown = bill ? dayOf(bill, done) : `${addMonths(thisMonth(), 1)}-01`
  const [kind, setKind] = useState<BillKind>(bill?.kind ?? start?.kind ?? 'Bill'), [n, setN] = useState(bill?.n ?? start?.n ?? ''), [a, setA] = useState(bill ? String(bill.a) : '')
  const [day, setDay] = useState(shown), [every, setEvery] = useState(bill?.every ?? start?.every ?? 1), [own, setOwn] = useState(every && !EVERY.includes(every) ? String(every) : null), [card, setCard] = useState(bill?.card ?? false), [via, setVia] = useState(bill?.via ?? ''), [error, setError] = useState('')
  const credit = book.cards.filter((c) => c.type === CREDIT), names = [...new Set([...credit.map((c) => c.name), ...(bill?.via ? [bill.via] : [])])], chosen = credit.find((c) => c.name === via)
  const all = (useBills().data ?? []).filter((b) => !isEmi(b)), used = billTags(all), [tag, setTag] = useState(bill?.tag ?? start?.tag ?? ''), [fresh, setFresh] = useState('')
  const tags = [...used, ...TAG_IDEAS, tag].filter((t, i, l) => t && t !== NEW_TAG && l.findIndex((u) => same(u, t)) === i).sort((x, y) => x.localeCompare(y))
  /** The payment as it is typed now, with the ID it will have. */
  const [id] = useState(() => bill?.id ?? crypto.randomUUID())
  const draft = (): Bill => {
    // With the same date and rhythm, the first payment stays as it was. Otherwise the 31st could turn into the 28th for good.
    const keep = bill && day === shown && every === bill.every, typed = fresh.trim()
    return { year: bill?.year ?? year, id, kind, n: n.trim(), a: cents(parseAmount(a)), start: keep ? bill.start : day, every, times: 0, card, via: card ? via : '', tag: tag === NEW_TAG ? (tags.find((t) => same(t, typed)) ?? typed) : tag }
  }
  /** What is still to pay, with this one, in the month it is next due. */
  const coming = () => {
    if (!(parseAmount(a) > 0) || !day || !fits(every)) return ''
    const b = draft(), turn = nextTurn(b, todayKey())
    if (turn === null) return ''
    const month = dayOf(b, turn).slice(0, 7)
    return `Upcoming in ${monthLabel(month)}: ${inr(totalAhead(ahead([...all.filter((x) => x.id !== id), b], month, 1, todayKey())))}`
  }
  const submit = () => {
    const amount = parseAmount(a)
    if (!n.trim()) return setError('Enter a name.')
    if (!(amount > 0)) return setError('Enter an amount above 0.')
    if (!day) return setError('Choose the next due date.')
    if (!bill && !year) return setError(NO_SHEET)
    if (card && !via && names.length && !(bill?.card && !bill.via)) return setError('Choose which card.')
    if (tag === NEW_TAG && !fresh.trim()) return setError('Enter a name for the new tag.')
    if (!fits(every)) return setError(`Enter the number of months, from 1 to ${EVERY_MAX}.`)
    const next = coming()
    close()
    save(jobs.bill(draft()))
    toast([bill ? 'Changes saved' : `${n.trim()} added`, next].filter(Boolean).join('. '))
  }
  const remove = () => {
    close()
    save(jobs.dropBill(bill!))
    toast(`Removed ${bill!.n}`, () => save(jobs.bill(bill!)))
  }
  const pick = (k: BillKind) => { setKind(k); setOwn(null); setEvery(k === 'Insurance' ? 12 : 1); setError('') }
  return (
    <Form title={bill ? 'Edit recurring payment' : 'Add a recurring payment'} onSubmit={submit} close={close} error={error}
      buttons={<>{bill && <button type="button" className="btn danger" onClick={remove}>Remove</button>}<button className="btn primary">{bill ? 'Save changes' : 'Add'}</button></>}>
      <label><span>Amount each time</span><div className="amt">₹<input ref={focus} name="a" inputMode="decimal" autoComplete="off" placeholder="0" value={a} onChange={(e) => setA(e.target.value)} /></div></label>
      <div className="g2">
        <label><span>Kind</span><select className="field" name="kind" value={kind} onChange={(e) => pick(e.target.value as BillKind)}><Options of={BILL_KINDS.filter((k) => k !== 'Salary' && k !== 'EMI')} /></select></label>
        <label><span>Name</span><input className="field" name="n" autoComplete="off" maxLength={200} value={n} onChange={(e) => setN(e.target.value)} /></label>
      </div>
      <div className="g2">
        <label><span>Next due date</span><input className="field" type="date" name="day" min="2000-01-01" max="2100-12-31" value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <label><span>How often</span><select className="field" name="every" value={own === null ? every : OWN} onChange={(e) => { const v = e.target.value; setOwn(v === OWN ? '' : null); setEvery(v === OWN ? 0 : Number(v)); setError('') }}>{EVERY.map((x) => <option key={x} value={x}>{everyLabel(x)}</option>)}<option value={OWN}>Custom</option></select></label>
      </div>
      {own !== null && <label><span>Months until it is due again</span><input className="field" name="months" inputMode="numeric" autoComplete="off" autoFocus={!own} maxLength={3} placeholder="15" value={own} onChange={(e) => { setOwn(e.target.value); setEvery(Number(e.target.value.trim())); setError('') }} />{fits(every) && !!day && <small className="muted">After {dayLabel(day)}, it is due again on {dayLabel(dayOf(draft(), (bill && day === shown && every === bill.every ? done : 0) + 1))}.</small>}</label>}
      <div className="g2">
        <label><span>Tag</span><select className="field" name="tag" value={tag} onChange={(e) => { setTag(e.target.value); setError('') }}><option value="">No tag</option><Options of={tags} /><option value={NEW_TAG}>New tag</option></select></label>
        {tag === NEW_TAG && <label><span>New tag</span><input className="field" name="fresh" autoFocus autoComplete="off" maxLength={40} value={fresh} onChange={(e) => setFresh(e.target.value)} /></label>}
      </div>
      <label className="check"><input type="checkbox" name="card" checked={card} onChange={(e) => { setCard(e.target.checked); setError('') }} /><span>I pay this with a credit card<small className="muted">{card ? 'It goes on that card\'s bill.' : 'Leave it off for UPI or a bank account.'}</small></span></label>
      {card && names.length > 0 && <label><span>Which card</span><select className="field" name="via" value={via} onChange={(e) => { setVia(e.target.value); setError('') }}><option value="">Choose a card</option><CardOptions of={names} type={() => CREDIT} /></select></label>}
      {card && chosen && !hidden.has('forecast') && <p className="muted small">{hasDates(chosen) ? `Card forecast adds it to the ${via} bill until its due date. Then the expense you enter counts.` : `Set the bill cycle of ${via} in Settings, so Card forecast can add this to the right bill.`}</p>}
      {coming() && <p className="coming num" role="status">{coming()}<small>With this payment</small></p>}
      <p className="muted small">If the amount changes each time, enter what you usually pay. This does not add an expense.</p>
    </Form>
  )
}

/** Renames a recurring tag on every payment that has it, or takes it off them. */
export function BillTagForm({ tag, then, close }: { tag: string; then: (now: string) => void; close: () => void }) {
  const { save, toast } = useView(), all = useBills().data ?? [], focus = useFocus(), [n, setN] = useState(tag), [error, setError] = useState('')
  const has = all.filter((b) => b.tag === tag)
  const change = (to: string, text: string) => {
    close()
    has.forEach((b) => save(jobs.bill({ ...b, tag: to })))
    then(to)
    toast(text, () => { has.forEach((b) => save(jobs.bill(b))); then(tag) })
  }
  const submit = () => {
    const to = n.trim()
    if (!to) return setError('Enter a name.')
    if (to === tag) return close()
    change(billTags(all).find((t) => t !== tag && same(t, to)) ?? to, `${tag} is now ${to}`)
  }
  return (
    <Form title="Edit tag" onSubmit={submit} close={close} error={error}
      buttons={<><button type="button" className="btn danger" onClick={() => change('', `Removed the tag ${tag}`)}>Remove tag</button><button className="btn primary">Save</button></>}>
      <label><span>Name</span><input ref={focus} className="field" name="n" autoComplete="off" maxLength={40} value={n} onChange={(e) => setN(e.target.value)} /></label>
      <p className="muted small">Used on {has.length === 1 ? 'one payment' : `${has.length} payments`}. Removing the tag keeps the payments. Your expense tags are not changed.</p>
    </Form>
  )
}

export function SalaryForm({ now, close }: { /** What is used until an amount is set. */ now?: number; close: () => void }) {
  const { save, toast } = useView(), set = useBills().data?.find(isSalary), year = useSheetYear(), focus = useFocus()
  const [a, setA] = useState(set || now ? String(set?.a ?? now) : ''), [error, setError] = useState('')
  const submit = () => {
    const amount = parseAmount(a)
    if (!(amount > 0)) return setError('Enter an amount above 0.')
    if (!set && !year) return setError(NO_SHEET)
    close()
    save(jobs.bill({ year: set?.year ?? year, id: 'my-salary', kind: 'Salary', n: 'Salary', a: cents(amount), start: set?.start ?? `${thisMonth()}-01`, every: 1, times: 0 }))
    toast(`Your salary is ${inr(cents(amount))} a month`)
  }
  return (
    <Form title="Your salary" onSubmit={submit} close={close} error={error}
      buttons={<>{set && <button type="button" className="btn danger" onClick={() => { close(); save(jobs.dropBill(set)); toast('Removed the amount you set', () => save(jobs.bill(set))) }}>Remove</button>}<button className="btn primary">Save</button></>}>
      <label><span>What you receive each month</span><div className="amt">₹<input ref={focus} name="a" inputMode="decimal" autoComplete="off" placeholder="0" value={a} onChange={(e) => setA(e.target.value)} /></div></label>
      <p className="muted small">It is not added to your income. Without an amount here, your latest salary is used.</p>
    </Form>
  )
}

/** On the Dashboard: next month's card bills, or a way to set the card dates they need. */
export function NextMonth() {
  const { book } = useView(), f = useForecast(), month = addMonths(thisMonth(), 1)
  if (!f.ready && !f.error && book.cards.some((c) => c.type === CREDIT)) return <StripBones />
  if (!f.ready || (!f.dated.length && !f.unset.length)) return null
  const { pay, rest, left } = f.look(month), name = mon(Number(month.slice(5)))
  return (
    <section className="panel budget none">
      {f.dated.length ? <div><h2>{inr(pay)} in card bills in {name}</h2><p className="muted">{!f.salary ? 'Set your salary to see what will be left.' : left < 0 ? `Your salary will be ${inr(-left)} short.` : `${inr(left)} of your salary will be left${rest ? ' after your other bills too' : ''}.`}</p></div>
        : <div><h2>Card forecast</h2><p className="muted">Set the bill cycle, due date and limit of each credit card to see what you have to pay in {name}.</p></div>}
      <Link className="btn" to="/forecast">{f.dated.length ? 'See the bills' : 'Set up'}</Link>
    </section>
  )
}
