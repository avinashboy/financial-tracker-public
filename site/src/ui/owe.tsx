import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { inr, mon, parseAmount, today } from '../lib/format'
import type { Entry, Owed } from '../lib/types'
import { useView } from './context'
import { jobs, useOwed } from './data'
import { Form, useFocus } from './forms'
import { TagPicker } from './TagPicker'
import { dayLabel, monthKey, monthLabel, newOwe, OweFields, oweOf } from './owe-fields'

const pad = (n: number) => String(n).padStart(2, '0')
const total = (l: Owed[]) => l.reduce((t, c) => t + c.a, 0)
export const isDue = (c: Owed) => { const now = today(); return !c.got && c.due <= monthKey(now.y, now.m) }

/** Everything about the repayment, for the income's notes. */
function notes(c: Owed, on: string) {
  const months = (Number(on.slice(0, 4)) - Number(c.on.slice(0, 4))) * 12 + Number(on.slice(5, 7)) - Number(c.on.slice(5, 7))
  const from = months === 1 ? 'received from the previous month' : months < 1 ? 'received back in the same month' : `received from ${monthLabel(c.on)}`
  const what = c.n.length > 120 ? c.n.slice(0, 119) + '…' : c.n
  const link = c.ex ? ` ${location.origin}/expenses?y=${c.on.slice(0, 4)}&m=${Number(c.on.slice(5, 7))}&d=${Number(c.on.slice(8))}` : ''
  return `Money ${from}. ${c.tag} repaid ${inr(c.a)} for ${what}, spent on ${dayLabel(c.on)}${c.paid ? ` with ${c.paid}` : ''}. Received on ${dayLabel(on)}.${link}`
}

/** Ticks money off as received today, which adds it to this month's income. Undo and Move back reverse it. */
export function useReceive() {
  const { book, save, toast } = useView()
  const back = (c: Owed, on: string, inc: string) => save(jobs.unreceive(c, Number(on.slice(0, 4)), inc))
  return {
    receive: (c: Owed) => {
      const now = today(), on = `${now.y}-${pad(now.m)}-${pad(now.d)}`
      if (!book.years.includes(now.y)) return toast(`Link a sheet for ${now.y} in Settings first, so the income has a place to go.`)
      const income: Entry = { id: `${c.id}-${c.turn}`, k: 'inc', m: now.m, d: now.d, n: `${c.tag} repaid`, a: c.a, tag: c.tag, note: notes(c, on) }
      save(jobs.receive(c, now.y, income, on))
      toast(`${inr(c.a)} from ${c.tag} added to ${mon(now.m)} income`, () => back(c, on, income.id))
    },
    moveBack: (c: Owed) => { back(c, c.got, c.inc); toast(`${c.tag} is back on the list, and the income is removed`) },
  }
}

/** Adds money to collect, or changes it. What came from an expense keeps that expense's name and date. */
export function OweForm({ owed, close }: { owed?: Owed; close: () => void }) {
  const { book, save, toast } = useView(), now = today(), focus = useFocus(!owed)
  const [owe, setOwe] = useState(() => (owed ? oweOf(owed) : newOwe())), [tag, setTag] = useState(owed?.tag ?? '')
  const [n, setN] = useState(owed?.n ?? ''), [on, setOn] = useState(owed?.on ?? `${now.y}-${pad(now.m)}-${pad(now.d)}`), [error, setError] = useState('')
  const submit = () => {
    const a = parseAmount(owe.a), year = Number(on.slice(0, 4))
    if (!n.trim()) return setError('Enter what the money is for.')
    if (!on) return setError('Choose a date.')
    if (!tag || tag === 'Self') return setError('Choose the person who will pay you back.')
    if (!(a > 0)) return setError('Enter an amount above 0.')
    if (!owed && !book.years.includes(year)) return setError(`${year} has no sheet. Link one in Settings, or choose another date.`)
    close()
    save(jobs.owe(owed?.year ?? year, { id: owed?.id ?? crypto.randomUUID(), ex: owed?.ex ?? '', paid: owed?.paid ?? '', tag, a: Math.round(a * 100) / 100, due: owe.due, n: n.trim(), on }))
    toast(owed ? 'Changes saved' : `${inr(a)} to collect from ${tag}`)
  }
  const remove = () => {
    close()
    save(jobs.dropOwed(owed!))
    toast(`Removed ${owed!.tag} from the list`, () => save(jobs.owe(owed!.year, owed!)))
  }
  return (
    <Form title={owed ? 'Money to collect' : 'Add money to collect'} onSubmit={submit} close={close} error={error}
      buttons={<>{owed && <button type="button" className="btn danger" onClick={remove}>Remove</button>}<button className="btn primary">{owed ? 'Save changes' : 'Add to list'}</button></>}>
      {owed?.ex ? <p className="muted">{owed.tag} owes you for {owed.n}, spent on {dayLabel(owed.on)}{owed.paid && ` with ${owed.paid}`}. To change the person, edit that expense.</p> : <>
        <TagPicker label="Who will pay you back?" value={tag} tags={tag && !book.tags.includes(tag) ? [...book.tags, tag] : book.tags} onChange={setTag} />
        <div className="g2">
          <label><span>What is it for?</span><input ref={focus} className="field" name="for" autoComplete="off" maxLength={200} value={n} onChange={(e) => setN(e.target.value)} /></label>
          <label><span>Date you paid</span><input className="field" type="date" name="on" min={owed ? `${owed.year}-01-01` : undefined} max={owed ? `${owed.year}-12-31` : undefined} value={on} onChange={(e) => setOn(e.target.value)} /></label>
        </div>
      </>}
      <OweFields value={owe} onChange={setOwe} />
      <p className="muted small">{owed ? 'Removing it from the list does not change any expense.' : 'This only adds a reminder. To record the spending too, add an expense and tick "Collect this money back".'}</p>
    </Form>
  )
}

/** On the Dashboard, only when there is something to ask for by now. */
export function DueNow() {
  const due = useOwed().data?.filter(isDue) ?? []
  if (!due.length) return null
  const people = [...new Set(due.map((c) => c.tag))]
  return (
    <section className="panel budget none">
      <div><h2>{inr(total(due))} to collect</h2><p className="muted">From {people.slice(0, 3).join(', ')}{people.length > 3 && ` and ${people.length - 3} more`}.</p></div>
      <Link className="btn" to="/collect">See the list</Link>
    </section>
  )
}
