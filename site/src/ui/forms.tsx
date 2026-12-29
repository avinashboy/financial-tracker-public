import { useForm } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { dropKey, getKeys, putKey } from '../source'
import { budgetOf, count, inr, mon, parseAmount, pick, sum, today, todayKey } from '../lib/format'
import { dayOf, turnIn } from '../lib/bills'
import { billFor, boughtOf, canLink, cardPaid, CREDIT, forId, hasDates, nextBill, SAFE, usedOf, type Bought, type Dated } from '../lib/cards'
import { divide, type Split } from '../lib/split'
import { closed, EMI_TAG, emisOf, endOf, mayClose, monthFor, payId, paysOf, type Emi } from '../lib/emi'
import { EMOTIONS, TYPES, same, type Bill, type Card, type Entry, type Kind, type ListKind, type OwedInput } from '../lib/types'
import { Bank, CardOptions, LogoForm, useLogo } from './bank'
import { CloseButton, Options, Seg } from './bits'
import { useView } from './context'
import { explain, jobs, useCards, useOwed } from './data'
import { AskClosed, EndNote, ForEmi, PaysNote, type For } from './emi'
import { newSplit, old, SplitFields, SplitPaid, splitError, splitOf } from './split'
import { TagPicker } from './TagPicker'
import { dayLabel, monthLabel, newOwe, OweFields, oweOf, type Owe } from './owe-fields'

const pad = (n: number) => String(n).padStart(2, '0')
const withOld = (a: string[], x?: string) => (x && !a.includes(x) ? [...a, x] : a)

export function Form({ title, onSubmit, close, error, children, buttons }: { title: string; onSubmit: () => void; close: () => void; error?: string; children: ReactNode; buttons: ReactNode }) {
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); onSubmit() }}>
      <div className="dh"><h2 id="dt">{title}</h2><CloseButton onClick={close} /></div>
      {children}<p className="err" role="alert">{error}</p><div className="act">{buttons}</div>
    </form>
  )
}

/** Focuses without scrolling, because the sheet is still sliding in. */
export function useFocus(on = true) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (on) ref.current?.focus({ preventScroll: true }) }, [on])
  return ref
}

/** year is set when the entry is not in the year on screen. fill is what a new expense starts with, its pays the month of an EMI that it is for, and its ends the EMI that it closes early. closes is the EMI that an entry is about to close. */
export function EntryForm({ kind, entry, closes, year, fill, close }: { kind: Kind; entry?: Entry; closes?: string; year?: number; fill?: { n: string; a?: number; date: string; card?: string; tag?: string; pays?: { b: Bill; month: string }; ends?: Emi }; close: () => void }) {
  const { book, y: shown, m, d, go, save, toast, hidden } = useView(), y = year ?? shown
  const logo = useLogo(), qc = useQueryClient()
  const now = today(), names = book.cards.map((c) => c.name)
  const typeOf = (card: string) => book.cards.find((c) => c.name === card)?.type ?? ''
  // The payment type decides which cards are offered. An entry being edited keeps its own pair, even if that card was since removed or retyped.
  const cardsFor = (type: string) => withOld(book.cards.filter((c) => c.type === type).map((c) => c.name), entry?.type === type ? entry.card : undefined)
  const types = TYPES.filter((t) => t === entry?.type || book.cards.some((c) => c.type === t))
  const cardAfter = (type: string) => { const a = cardsFor(type); return a.length === 1 ? a[0] : entry?.type === type ? (entry.card ?? '') : '' }
  const has = (t: string) => (book.tags.includes(t) ? t : (book.tags[0] ?? ''))
  const card = fill?.card ?? (entry ? (entry.card ?? '') : names.includes('UPI') ? 'UPI' : (names[0] ?? ''))
  const date = fill?.date ?? (entry ? `${y}-${pad(entry.m)}-${pad(entry.d)}` : d ? `${y}-${pad(m)}-${pad(d)}` : y === now.y && (!m || m === now.m) ? `${y}-${pad(now.m)}-${pad(now.d)}` : `${y}-${pad(m || 1)}-01`)
  const focus = useFocus(!entry)
  const [error, setError] = useState('')
  // An expense pays the EMI that was chosen for it, or else the one that has its name.
  const read = useCards(), kept = read.books.some((b) => b.year === y)
  // The EMIs as they are without the expense being edited, so its own month is free for it. was is the month it pays now, and tied whether its ID says so, not only its name.
  const emis = entry && read.ready ? emisOf(read.bills, read.books.map((b) => (b.year === y ? { ...b, entries: b.entries.filter((e) => e.id !== entry.id) } : b)), todayKey()) : read.emis
  const was = entry && read.emis.flatMap((e) => e.turns.filter((t) => t.paid.some((p) => p.e.id === entry.id)).map((t) => ({ b: e.b, month: t.month })))[0], tied = !!was && entry!.id.startsWith(was.b.id + '-')
  const [picked, setChosen] = useState<For | null | undefined>(closes ? { id: closes, close: true } : undefined), chosen = picked !== undefined ? picked : was ? { id: was.b.id, close: false } : null, [charge, setCharge] = useState('')
  const offered = entry ? (kept ? emis : []) : emis.filter((e) => e.left)
  const linked = chosen ? emis.find((e) => e.b.id === chosen.id) : undefined, ends = fill?.ends ?? (chosen?.close ? linked : undefined)
  const pays = (n: string, day: string) => {
    if (ends) return undefined
    if (tied && was && linked?.b.id === was.b.id) return { ...was, a: 0 }
    const t = linked && monthFor(linked, day)
    if (entry) return linked && t ? { b: linked.b, month: t.month, a: t.a } : undefined
    return fill?.pays ?? (linked && t ? { b: linked.b, month: t.month, a: t.a } : paysOf(emis, n, day))
  }
  // A payment of a card can be for one thing bought with it, which can be on a later bill than the next one.
  const linkedTo = boughtOf(entry?.id), [thing, setThing] = useState(linkedTo ?? '')
  const all = read.books.flatMap((b) => b.entries.filter((e) => e.k === 'ex').map((e): Bought => ({ day: `${b.year}-${pad(e.m)}-${pad(e.d)}`, e }))), paidFor = all.filter((x) => entry && boughtOf(x.e.id) === entry.id)
  const paysCard = (v: { k: Kind; n: string; type: string; card: string }) => (v.k === 'ex' && !chosen && !fill && !lines.length && (!entry || kept) ? cardPaid(read.credit, v) : undefined)
  /** What was bought with that card and is on a bill still to be paid, and has no payment of its own yet. */
  const things = (card: string) => { const taken = new Set(all.filter((x) => x.e.id !== entry?.id).map((x) => boughtOf(x.e.id))); return read.made.filter((b) => b.card.name === card && (b.due >= todayKey() || b.bought.some((x) => x.e.id === linkedTo))).flatMap((b) => b.bought).filter((x) => canLink(x.e) && x.e.id !== entry?.id && !taken.has(x.e.id)).sort((x, z) => z.day.localeCompare(x.day)) }
  /** What the payment is for when it is saved. A link to something that is not loaded stays. */
  const boughtFor = (v: { k: Kind; n: string; type: string; card: string }) => { const c = paysCard(v), x = all.find((x) => x.e.id === thing); return !thing || v.k !== 'ex' || chosen ? undefined : !x || (c ? x.e.card === c.name : thing === linkedTo) ? thing : undefined }
  /** Fills in what the EMI is known by. What was typed by hand stays. */
  const choose = (next: For | null) => {
    const v = form.state.values, usualOf = (c: For | null) => { const e = c && !c.close ? emis.find((x) => x.b.id === c.id) : undefined, t = e && monthFor(e, v.date); return t ? String(t.a) : '' }
    const nameOf = (c: For | null) => emis.find((x) => x.b.id === c?.id)?.b.n ?? ''
    // An expense that is already there keeps its name and amount.
    if (!entry && (!v.a || (chosen && v.a === usualOf(chosen)))) form.setFieldValue('a', usualOf(next))
    if (!entry && (!v.n.trim() || (chosen && v.n === nameOf(chosen)))) form.setFieldValue('n', nameOf(next))
    if (next) form.setFieldValue('tag', book.tags.find((t) => same(t, EMI_TAG)) ?? EMI_TAG)
    else if (same(v.tag, EMI_TAG)) form.setFieldValue('tag', entry && !same(entry.tag, EMI_TAG) ? entry.tag : has('Self'))
    if (next?.close) { setOwe(null); setSplit(null) }
    setError('')
    setChosen(next)
  }
  /** The one that is most likely meant: by its name, or else by its amount. */
  const guess = () => { const v = form.state.values, a = parseAmount(v.a), far = (e: Emi) => Math.abs((monthFor(e, v.date)?.a ?? e.b.a) - a); return (offered.find((e) => same(e.b.n, v.n)) ?? (a > 0 ? offered.filter((e) => e.left).sort((x, z) => far(x) - far(z))[0] : undefined) ?? offered[0]).b.id }
  const named = (n: string) => {
    const p = !entry && !fill && !chosen && form.state.values.k === 'ex' ? pays(n, form.state.values.date) : undefined
    if (!p) return
    form.setFieldValue('tag', book.tags.find((t) => same(t, EMI_TAG)) ?? EMI_TAG)
    if (!form.state.values.a) form.setFieldValue('a', String('a' in p ? p.a : p.b.a))
    if (p.b.via && names.includes(p.b.via)) { form.setFieldValue('type', typeOf(p.b.via)); form.setFieldValue('card', p.b.via); form.setFieldValue('date', dayOf(p.b, turnIn(p.b, p.month))) }
  }
  // Money to collect for this expense. Until it is touched here, it shows what the list has.
  const lines = useOwed().data?.filter((c) => entry && c.ex === entry.id) ?? [], several = lines.length > 1 || (lines.length === 1 && lines[0].tag !== entry?.tag), owed = several ? undefined : lines[0]
  const [typed, setOwe] = useState<Owe | null>(), owe = typed !== undefined ? typed : owed ? oweOf(owed, entry?.a) : null
  // A person is a tag. A name that is not one yet becomes one when it is saved.
  const tagFor = (who: string) => lines.find((c) => same(c.tag, who))?.tag ?? book.tags.find((t) => same(t, who)) ?? who.trim()
  // An expense is collected from its tag, or split between people, but not both.
  const [parted, setSplit] = useState<Split | null>(), split = parted !== undefined ? parted : several ? splitOf(lines) : null, paid = lines.some((c) => c.got), canCollect = !hidden.has('collect') || lines.length > 0

  const form = useForm({
    defaultValues: {
      k: kind, a: entry ? String(entry.a) : fill?.a !== undefined ? String(fill.a) : '', n: entry?.n ?? fill?.n ?? '', date, card, type: entry ? (entry.type ?? '') : typeOf(card),
      emo: entry?.emo ?? EMOTIONS[1], tag: entry?.tag ?? fill?.tag ?? has(kind === 'ex' ? 'Self' : 'Salary'), note: entry?.note ?? '',
    },
    onSubmit: ({ value: v }) => {
      const a = parseAmount(v.a), ex = v.k === 'ex', [yy, mm, dd] = v.date.split('-').map(Number)
      if (!(a >= 0)) return setError('Enter an amount.')
      if (!v.n.trim()) return setError(ex ? 'Enter a name.' : 'Enter a source.')
      if (!v.date || yy !== y) return setError(`Choose a date in ${y}.`)
      if (ex && !v.card && !names.length) return setError('Add a card in Settings first.')
      if (ex && !v.type) return setError('Choose a payment type.')
      if (ex && !v.card) return setError('Choose a card.')
      if (!v.tag) return setError(book.tags.length ? 'Choose a tag.' : 'Add a tag in Settings first.')
      const end = ex && ends ? endOf(ends, v.date) : undefined, extra = end && charge.trim() ? Math.round(parseAmount(charge) * 100) / 100 : 0
      if (end && !(a > 0)) return setError('Enter an amount above 0.')
      if (!(extra >= 0)) return setError('Check the foreclosure charge.')
      if (end && v.date > todayKey()) return setError('Choose the day you paid. It cannot be in the future.')
      if (end?.later) return setError('This EMI has payments after that month. Choose a later date.')
      const bought = boughtFor(v), emi = bought ? undefined : ends && end ? { b: ends.b, month: end.turn.month } : ex ? pays(v.n, v.date) : undefined
      if (ex && chosen && !emi) return setError('Every month of this EMI is paid. Choose another EMI.')
      // The ID of an expense says which month of an EMI it pays, so one that is linked, or no longer is, gets a new one.
      const stays = entry && (!ex ? !linkedTo : bought !== linkedTo ? lines.length > 0 : bought ? true : lines.length > 0 || (emi ? !!was && was.b.id === emi.b.id && (tied ? was.month === emi.month : !ends && same(v.n, was.b.n) && same(v.tag, EMI_TAG) && emi.month === v.date.slice(0, 7)) : !tied))
      if (entry && !stays && paidFor.length) return setError('A card payment is linked to this expense. Open that payment and choose the next bill first.')
      const next: Entry = {
        id: stays ? entry.id : bought ? forId(bought) : emi ? payId(emi.b, emi.month) : crypto.randomUUID(), k: v.k, m: mm, d: dd, n: v.n.trim(), a: Math.round(a * 100) / 100, tag: v.tag,
        ...(ex ? { card: v.card, type: v.type, emo: v.emo } : { note: v.note.trim() }),
      }
      let collect: OwedInput | OwedInput[] | null | undefined
      if (ex && !paid) {
        const by = v.type === v.card ? v.type : `${v.type}, ${v.card}`
        if (split) {
          const wrong = splitError(split, next.a)
          if (wrong) return setError(wrong)
          if (split.save === 'all' && old(qc.getQueryData<{ year: number; version: number | null }[]>(['years', 'scripts'])?.find((x) => x.year === y)?.version)) return setError(`Update the script in your ${y} sheet first, or save only your share.`)
          const { parts } = divide(split, next.a)
          if (split.save === 'mine') { next.a = parts[0]; if (lines.length) collect = null }
          else collect = split.people.flatMap((p, i) => (i && p.on && parts[i] > 0 ? [{ id: p.id, ex: next.id, tag: tagFor(p.who), a: parts[i], due: split.due, n: next.n, on: v.date, paid: by }] : []))
        } else if (owe) {
          const back = owe.a.trim() ? parseAmount(owe.a) : next.a
          if (v.tag === 'Self') return setError('Set the tag to the person who will pay you back.')
          if (!(back > 0)) return setError('Enter an amount to collect above 0.')
          collect = { id: owed?.id ?? crypto.randomUUID(), ex: next.id, tag: v.tag, a: Math.round(back * 100) / 100, due: owe.due, n: next.n, on: v.date, paid: by }
          if (several) collect = [collect]
        } else if (lines.length) collect = null
      }
      const limit = y === book.year ? budgetOf(book, mm) : 0, before = sum(pick(book, 'ex', mm))
      const after = before - (entry?.k === 'ex' && entry.m === mm ? entry.a : 0) + (ex ? next.a : 0)
      close()
      // The first EMI payment makes the tag.
      if (same(v.tag, EMI_TAG) && !book.tags.some((t) => same(t, EMI_TAG))) save(jobs.list({ op: 'save', kind: 'tag', name: EMI_TAG }))
      if (Array.isArray(collect)) for (const { tag } of collect) if (!book.tags.some((t) => same(t, tag)) && !lines.some((c) => c.tag === tag)) save(jobs.list({ op: 'save', kind: 'tag', name: tag }))
      // The old one goes first, so the month never has both and the budget email is not sent too early.
      const moved = entry && !stays ? entry : undefined, back = () => { save(jobs.remove(y, next)); if (moved) save(jobs.restore(y, moved)) }
      if (moved) save(jobs.remove(y, moved))
      save(jobs.save(y, next, moved ? undefined : entry, collect))
      if (ends && end) {
        // The charge is an expense of its own, for the same month of the EMI.
        const fee: Entry | undefined = extra ? { ...next, id: payId(ends.b, end.turn.month), n: `${ends.b.n.slice(0, 180)} foreclosure charge`, a: extra } : undefined
        if (fee) save(jobs.save(y, fee))
        save(jobs.bill(closed(ends, v.date, next.a + extra)))
        return toast(`${ends.b.n} is closed`, () => { save(jobs.bill(ends.b)); if (moved || !entry) back(); else save(jobs.save(y, entry, next)); if (fee) save(jobs.remove(y, fee)) })
      }
      if (!year && m && (m !== mm || (d && d !== dd))) go({ m: mm, d: d && dd })
      const gone = bought && all.find((x) => x.e.id === bought)?.e.n.trim()
      if (moved) return toast(gone ? `Counts as the payment for ${gone}` : linkedTo && !emi ? 'Counts for the next bill' : emi ? `Counts as the ${monthLabel(emi.month)} payment of ${emi.b.n}` : 'No longer counts for an EMI', back)
      toast(limit && before < limit && after >= limit ? `You have reached your budget for ${mon(mm)}` : entry ? 'Changes saved' : `Added ${next.n} to ${mon(mm)}`)
    },
  })
  // The EMIs can arrive after the name was typed.
  useEffect(() => { named(form.state.values.n) }, [emis.length > 0])
  const remove = () => {
    close()
    save(jobs.remove(y, entry!))
    toast(`Deleted ${entry!.n}`, () => save(jobs.restore(y, entry!)))
  }

  return (
    <form.Subscribe selector={(s) => s.values.k}>
      {(k) => {
        const what = k === 'ex' ? 'expense' : 'income'
        return (
          <Form title={fill?.ends ? 'Close EMI early' : `${entry ? 'Edit' : 'Add'} ${what}`} onSubmit={() => void form.handleSubmit()} close={close} error={error}
            buttons={<>{entry && <button type="button" className="btn danger" onClick={remove}>Delete</button>}<button className="btn primary">{ends && k === 'ex' ? 'Close EMI' : entry ? 'Save changes' : 'Add ' + what}</button></>}>
            {!entry && !fill?.pays && !fill?.ends && <Seg<Kind> value={k} options={[['ex', 'Expense'], ['inc', 'Income']]} onChange={(v) => { form.setFieldValue('k', v); form.setFieldValue('tag', has(v === 'ex' ? 'Self' : 'Salary')) }} />}
            <form.Field name="a">{(f) => <label><span>Amount</span><div className="amt">₹<input ref={focus} name="a" inputMode="decimal" autoComplete="off" placeholder="0" value={f.state.value} onFocus={(e) => { if (fill?.pays) e.target.select() }} onChange={(e) => f.handleChange(e.target.value)} /></div></label>}</form.Field>
            <div className="g2">
              <form.Field name="n">{(f) => <label><span>{k === 'ex' ? 'Name' : 'Source'}</span><input className="field" name="n" autoComplete="off" maxLength={200} value={f.state.value} onChange={(e) => { f.handleChange(e.target.value); named(e.target.value) }} /></label>}</form.Field>
              <form.Field name="date">{(f) => <label><span>Date</span><input className="field" type="date" name="date" min={`${y}-01-01`} max={`${y}-12-31`} value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} /></label>}</form.Field>
            </div>
            {k === 'ex' && !fill && !lines.length && offered.length > 0 && !hidden.has('emi') && <>
              <label className="check"><input type="checkbox" name="foremi" checked={!!chosen} onChange={(e) => choose(e.target.checked ? { id: guess(), close: false } : null)} /><span>This is for an EMI</span></label>
              {chosen && <ForEmi value={chosen} emis={offered} onChange={choose} />}
            </>}
            {k === 'ex' && ends && <>
              <form.Subscribe selector={(s) => s.values.date}>{(day) => <EndNote emi={ends} day={day || date} />}</form.Subscribe>
              <label><span>Foreclosure charge with GST, if any</span><input className="field" name="charge" inputMode="decimal" autoComplete="off" placeholder="0" value={charge} onChange={(e) => { setCharge(e.target.value); setError('') }} /></label>
            </>}
            {k === 'ex' && <form.Subscribe selector={(s) => s.values}>{(v) => { const p = pays(v.n, v.date); const e = p && emis.find((x) => x.b.id === p.b.id), a = parseAmount(v.a); return p && <><PaysNote b={p.b} month={p.month} />{e && !lines.length && mayClose(e, p.month, a) && <AskClosed n={p.b.n} a={a} onYes={() => choose({ id: p.b.id, close: true })} />}</> }}</form.Subscribe>}
            {k === 'ex' && <form.Subscribe selector={(s) => s.values}>{(v) => { const c = paysCard(v); return c && v.date && <PaysFor card={c} day={v.date} a={parseAmount(v.a)} things={things(c.name)} value={boughtFor(v) ?? ''} onChange={(x) => { setThing(x); setError('') }} /> }}</form.Subscribe>}
            {k === 'ex' && <>
              <div className="g2">
                <form.Field name="type">{(f) => <label><span>Payment type</span><select className="field" name="type" value={f.state.value} onChange={(e) => { f.handleChange(e.target.value); form.setFieldValue('card', cardAfter(e.target.value)); setError('') }}>{!f.state.value && <option value="">Choose type</option>}<Options of={types} /></select></label>}</form.Field>
                <form.Subscribe selector={(s) => s.values.type}>{(type) => (
                  <form.Field name="card">{(f) => <label><span>Card</span><select className="field" name="card" data-b={f.state.value ? logo(f.state.value, type) : undefined} disabled={!type && !f.state.value} value={f.state.value} onChange={(e) => f.handleChange(e.target.value)}>{!f.state.value && <option value="">{type ? 'Choose card' : 'Choose type first'}</option>}<CardOptions of={cardsFor(type)} type={() => type} /></select></label>}</form.Field>
                )}</form.Subscribe>
              </div>
              <form.Subscribe selector={(s) => s.values}>{(v) => <CardNote card={book.cards.find((x) => x.name === v.card && x.type === v.type)} day={v.date} a={parseAmount(v.a)} old={entry && { day: date, e: entry }} />}</form.Subscribe>
              {paidFor.length > 0 && <p className="muted small">{inr(sum(paidFor.map((x) => x.e)))} of this was paid to the card on {dayLabel(paidFor[0].day)}.</p>}
              <form.Field name="emo">{(f) => (
                <div role="radiogroup" aria-labelledby="el"><p className="lab" id="el">How did it feel?</p>
                  <div className="emo">{EMOTIONS.map((x) => <label key={x}><input type="radio" name="emo" checked={f.state.value === x} onChange={() => f.handleChange(x)} /><span className={x}><i />{x}</span></label>)}</div></div>
              )}</form.Field>
            </>}
            <form.Field name="tag">{(f) => <TagPicker label="Tag" kind={k} value={f.state.value} tags={withOld(book.tags, entry?.tag)} onChange={(t) => { f.handleChange(t); setError('') }} />}</form.Field>
            {k === 'ex' && !ends && (paid && several ? <SplitPaid lines={lines} /> : owed?.got ? <p className="muted small">{owed.tag} paid this back on {Number(owed.got.slice(8))} {monthLabel(owed.got)}.</p> : <>
              {canCollect && <>
              <label className="check"><input type="checkbox" name="collect" checked={!!owe} onChange={(e) => { setSplit(null); setOwe(e.target.checked ? (owed ? oweOf(owed, entry?.a) : newOwe()) : null) }} /><span>Collect this money back</span></label>
              {owe && <form.Subscribe selector={(s) => s.values}>{(v) => <><p className="muted small">{!v.tag || v.tag === 'Self' ? 'Set the tag above to the person who will pay you back.' : `${v.tag} will be on your Collect list.`}</p><OweFields value={owe} whole={v.a} onChange={setOwe} /></>}</form.Subscribe>}
              </>}
              <label className="check"><input type="checkbox" name="split" checked={!!split} onChange={(e) => { setError(''); setOwe(null); setSplit(e.target.checked ? (several ? splitOf(lines) : newSplit(canCollect)) : null) }} /><span>Split with others</span></label>
              {split && <form.Subscribe selector={(s) => s.values.a}>{(a) => <SplitFields value={split} whole={a} year={y} canCollect={canCollect} onChange={(s) => { setError(''); setSplit(s) }} />}</form.Subscribe>}
            </>)}
            {k === 'inc' && <form.Field name="note">{(f) => <label><span>Notes</span><input className="field" name="note" maxLength={500} value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} /></label>}</form.Field>}
          </Form>
        )
      }}
    </form.Subscribe>
  )
}

export function BudgetForm({ close }: { close: () => void }) {
  const { book, y, m, save, toast } = useView()
  const now = budgetOf(book, m), focus = useFocus()
  const [v, setV] = useState(now ? now.toLocaleString('en-IN') : ''), [error, setError] = useState('')
  const submit = () => {
    const a = parseAmount(v)
    if (!(a > 0)) return setError('Enter an amount above 0.')
    close()
    save(jobs.budget(y, m, a))
    toast(`Budget for ${mon(m)} is ${inr(a)}`)
  }
  return (
    <Form title={`Budget for ${mon(m)} ${y}`} onSubmit={submit} close={close} error={error}
      buttons={<>{now > 0 && <button type="button" className="btn danger" onClick={() => { close(); save(jobs.budget(y, m, 0)); toast('Budget removed') }}>Remove</button>}<button className="btn primary">Save budget</button></>}>
      <label><span>Amount for the month</span><div className="amt">₹<input ref={focus} name="a" inputMode="decimal" autoComplete="off" placeholder="20,000" value={v} onChange={(e) => setV(e.target.value)} /></div></label>
      <p className="muted small">Counts every expense in the month. You get one email when you reach it. Later months use the same amount until you change it.</p>
    </Form>
  )
}

/** Removing keeps the name on past entries, and can be undone. */
export function useRemove() {
  const { book, save, toast } = useView()
  return (kind: ListKind, name: string) => {
    const card = kind === 'card', names = card ? book.cards.map((c) => c.name) : book.tags, pos = names.indexOf(name)
    if (names.length < 2) { toast(`Keep at least one ${kind}`); return false }
    const { type = '', bill, due, max } = card ? book.cards[pos] : {}
    save(jobs.list({ op: 'remove', kind, name }))
    toast(`Removed ${name}. Past entries keep it.`, () => save(jobs.list({ op: 'save', kind, name, type, bill, due, max, pos })))
    return true
  }
}

/** 16 becomes 16th */
export const nth = (n: number) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th')
/** What a credit card needs for the forecast, as typed. */
export interface Credit { bill: number; due: number; max: string }
export const creditOf = (c?: Card): Credit => ({ bill: c?.bill ?? 0, due: c?.due ?? 0, max: c?.max ? c.max.toLocaleString('en-IN') : '' })
/** The three together, or a sentence that says what is missing. */
export function readCredit(v: Credit) {
  const max = parseAmount(v.max)
  if (!v.bill) return 'Choose the bill cycle day.'
  if (!v.due) return 'Choose the due date.'
  if (!(max > 0)) return 'Enter the credit limit.'
  return { bill: v.bill, due: v.due, max }
}
export function CreditFields({ value: v, onChange }: { value: Credit; onChange: (v: Credit) => void }) {
  const day = (label: string, k: 'bill' | 'due') => <label><span>{label}</span><select className="field" name={k} value={v[k]} onChange={(e) => onChange({ ...v, [k]: Number(e.target.value) })}><option value={0}>Choose day</option>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{nth(i + 1)}</option>)}</select></label>
  return <>
    <div className="g3">{day('Bill cycle', 'bill')}{day('Due date', 'due')}<label><span>Credit limit</span><input className="field" name="max" inputMode="decimal" autoComplete="off" placeholder="1,00,000" value={v.max} onChange={(e) => onChange({ ...v, max: e.target.value })} /></label></div>
    {!!v.bill && !!v.due && <p className="muted small">Spending up to the {nth(v.bill)} goes on that month's bill, due on the {nth(v.due)}{v.due > v.bill ? '' : ' of the next month'}. Later spending goes on the next bill.</p>}
  </>
}

/** For a payment of a card: whether it is for the next bill or for one thing bought with the card. One of exactly the same amount is offered. */
function PaysFor({ card, day, a, things, value, onChange }: { card: Dated; day: string; a: number; things: Bought[]; value: string; onChange: (id: string) => void }) {
  const next = nextBill(card, day), x = things.find((t) => t.e.id === value), like = value ? undefined : things.find((t) => Math.abs(t.e.a - a) < 0.005 && billFor(card, t.day).due !== next)
  return <>
    <label><span>What is this payment for?</span><select className="field" name="payfor" value={x ? value : ''} onChange={(e) => onChange(e.target.value)}><option value="">The next bill, due {dayLabel(next)}</option>{things.map((t) => <option key={t.e.id} value={t.e.id}>{t.e.n.trim()}, {inr(t.e.a)}, {dayLabel(t.day)}</option>)}</select></label>
    {like && <div className="coming" role="status">Is this for {like.e.n.trim()}?<small>It is the same amount, but goes on the {card.name} bill due {dayLabel(billFor(card, like.day).due)}. This payment is taken off the one due {dayLabel(next)} now.</small><button type="button" className="btn" style={{ marginTop: 10 }} onClick={() => onChange(like.e.id)}>Yes, link it</button></div>}
    {x && <p className="muted small">Taken off the {card.name} bill due {dayLabel(billFor(card, x.day).due)}, which has {x.e.n.trim()} on it.</p>}
  </>
}

/** Under a credit card in the expense form: the bill it goes on, and how much of the limit is used with it. */
function CardNote({ card, day, a, old }: { card?: Card; day: string; a: number; /** The entry being edited, whose amount is already counted. */ old?: { day: string; e: Entry } }) {
  const { made, ready } = useCards(), now = todayKey()
  if (!card || !hasDates(card) || !day) return null
  const { due } = billFor(card, day), counted = old && old.e.card === card.name && billFor(card, old.day).due >= now ? old.e.a : 0
  const used = usedOf(made, card.name, now) - counted + (a > 0 && due >= now ? a : 0), over = !!card.max && ready && used > card.max * SAFE
  return <p className={over ? 'small warn' : 'muted small'}>Goes on the {card.name} bill due {dayLabel(due)}.{!!card.max && ready && ` ${over ? 'Careful: you' : 'You'} will have used ${Math.round((used / card.max) * 100)}% of its limit${over ? `, over your ${SAFE * 100}%` : ''}.`}</p>
}

/** moved is set on the card's own page, to follow a new name or a removal. Elsewhere a card links to that page. */
export function ItemForm({ kind, name, close, moved }: { kind: ListKind; name: string; close: () => void; moved?: (name?: string) => void }) {
  const { book, y, open, save, toast } = useView(), entries = book.entries.filter((e) => e.card === name).length
  const card = kind === 'card', names = card ? book.cards.map((c) => c.name) : book.tags, own = book.cards.find((c) => c.name === name), was = own?.type ?? ''
  const focus = useFocus(), remove = useRemove()
  const [v, setV] = useState(name), [type, setType] = useState(was), [credit, setCredit] = useState(() => creditOf(own)), [error, setError] = useState('')
  const submit = () => {
    const next = v.trim()
    if (!next) return setError('Enter a name.')
    if (names.some((x) => x !== name && same(x, next))) return setError('That name is already used.')
    const more = card && type === CREDIT ? readCredit(credit) : {}
    if (typeof more === 'string') return setError(more)
    close()
    save(jobs.list({ op: 'save', kind, old: name, name: next, type: card ? type : '', ...more }))
    toast('Changes saved')
    moved?.(next)
  }
  return (
    <Form title={card ? 'Edit card' : 'Rename tag'} onSubmit={submit} close={close} error={error}
      buttons={<><button type="button" className="btn danger" onClick={() => { close(); if (remove(kind, name)) moved?.() }}>Remove</button><button className="btn primary">Save changes</button></>}>
      {card && <div className="cardlogo"><Bank card={name} type={was} /><button type="button" className="btn" onClick={() => open((c) => <LogoForm card={{ name, type: was }} close={c} />)}>Change logo</button></div>}
      <label><span>Name</span><input ref={focus} className="field" name="v" maxLength={60} autoComplete="off" value={v} onChange={(e) => setV(e.target.value)} /></label>
      {card && <label><span>Type</span><select className="field" name="type" value={type} onChange={(e) => setType(e.target.value)}>{!was && <option value="">Choose type</option>}<Options of={TYPES} /></select></label>}
      {card && type === CREDIT && <CreditFields value={credit} onChange={(v) => { setCredit(v); setError('') }} />}
      <p className="muted small">Past entries will show the new name too.</p>
      {card && !moved && entries > 0 && <Link className="btn view" to="/card" search={{ card: name }} onClick={close}>View {count(entries)} in {y}</Link>}
    </Form>
  )
}

export const useKeys = () => useQuery({ queryKey: ['keys'], queryFn: () => getKeys() })

export function KeyForm({ id, close }: { id: string; close: () => void }) {
  const qc = useQueryClient(), { toast } = useView(), { data } = useKeys(), focus = useFocus()
  const key = data?.keys.find((k) => k.id === id), only = (data?.keys.length ?? 0) < 2
  const [v, setV] = useState(key?.name ?? ''), [error, setError] = useState(''), [sure, setSure] = useState(false), [busy, setBusy] = useState(false)
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try {
      await work()
      close()
      toast(done)
      await qc.invalidateQueries({ queryKey: ['keys'] })
    } catch (err) {
      setError(explain(err))
    } finally {
      setBusy(false)
    }
  }
  const rename = () => (v.trim() ? void run(() => putKey({ data: { id, name: v.trim() } }), 'Changes saved') : setError('Enter a name.'))
  const remove = () => (sure ? void run(() => dropKey({ data: { id } }), `Removed ${key?.name}`) : setSure(true))
  const note = only ? "This is your only key, so it can't be removed."
    : sure ? `${key?.current ? 'You signed in with this key, so you will be signed out. ' : ''}This cannot be undone.` : 'Removing a key stops it from signing in.'
  return (
    <Form title="Edit key" onSubmit={rename} close={close} error={error}
      buttons={<><button type="button" className="btn danger" disabled={only || busy} onClick={remove}>{sure ? 'Remove for good' : 'Remove'}</button><button className="btn primary" disabled={busy}>Save changes</button></>}>
      <label><span>Name</span><input ref={focus} className="field" name="v" maxLength={60} autoComplete="off" value={v} onChange={(e) => setV(e.target.value)} /></label>
      <p className="muted small">{note}</p>
    </Form>
  )
}
