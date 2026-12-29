import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { addMonths, ahead, billTags, dayOf, isSalary, nextTurn, totalAhead } from '../lib/bills'
import { CREDIT } from '../lib/cards'
import { isEmi } from '../lib/emi'
import { inr, inr0, todayKey } from '../lib/format'
import { same, type Bill, type BillKind } from '../lib/types'
import { Bank } from '../ui/bank'
import { BillForm, BillTagForm, everyLabel, thisMonth } from '../ui/bills'
import { Panel } from '../ui/bits'
import { useView } from '../ui/context'
import { explain, useBills } from '../ui/data'
import { Head } from '../ui/Head'
import { Icon } from '../ui/Icon'
import { dayLabel, monthLabel } from '../ui/owe-fields'
import { RecurringBones } from '../ui/skeleton'

export const Route = createFileRoute('/recurring')({ component: Recurring, head: () => ({ meta: [{ title: 'Recurring | Financial Tracker' }] }) })

const SOME_CARD = 'A credit card' // which one was never chosen
/** How many months from next month on. 0 is what is left of this one. */
const SPANS: [number, string][] = [[0, 'This month'], [1, 'Next month'], [3, 'Next 3 months'], [6, 'Next 6 months'], [12, 'Next year']]
/** Offered until there is one with that name. Everything can be changed in the form. */
const IDEAS: { n: string; kind: BillKind; every: number; tag: string }[] = [
  { n: 'YouTube', kind: 'Subscription', every: 1, tag: 'Music and video' }, { n: 'Spotify', kind: 'Subscription', every: 1, tag: 'Music and video' }, { n: 'Net bill', kind: 'Bill', every: 3, tag: 'Internet' },
  { n: 'Phone bill', kind: 'Bill', every: 12, tag: 'Phone' }, { n: 'Website domain', kind: 'Bill', every: 12, tag: 'Website' }, { n: 'Website subscription', kind: 'Subscription', every: 12, tag: 'Website' },
  { n: 'Learning', kind: 'Subscription', every: 1, tag: 'Learning' },
]

/** What has to be paid again and again, and how much of it is coming. EMIs have their own page. */
function Recurring() {
  const { open } = useView(), { data: bills, error, refetch } = useBills(), [picked, setSpan] = useState<number | null>(null), [month, setMonth] = useState(''), [only, setOnly] = useState<string | null>(null)
  const add = () => open((c) => <BillForm close={c} />)
  const head = <Head title="Recurring" period={false} action={<button className="btn primary add" onClick={add}>Add</button>} />
  if (!bills) return <>{head}{error ? <section className="panel"><div className="empty"><p className="muted">{explain(error)}</p><button className="btn" onClick={() => void refetch()}>Try again</button></div></section> : <RecurringBones />}</>

  const now = todayKey(), here = thisMonth(), next = addMonths(here, 1)
  const every = bills.filter((b) => !isSalary(b) && !isEmi(b)), tags = billTags(every), loose = every.some((b) => !b.tag)
  // One tag, or everything. An empty one stands for payments without a tag.
  const tag = only !== null && (only ? tags.includes(only) : loose) ? only : null, data = tag === null ? every : every.filter((b) => (b.tag ?? '') === tag)
  const all = data.map((b) => ({ b, turn: nextTurn(b, now) })), live = all.filter((x) => x.turn !== null), done = all.filter((x) => x.turn === null)
  const list = live.sort((x, y) => dayOf(x.b, x.turn!).localeCompare(dayOf(y.b, y.turn!)) || y.b.a - x.b.a)
  const look = (l: Bill[], n: number) => (n ? ahead(l, next, n) : ahead(l, here, 1, now)), span = picked ?? (look(every, 0).length ? 0 : 1), each = live.reduce((t, { b }) => t + b.a / b.every, 0)
  const name = (n: number) => (n < 2 ? monthLabel(n ? next : here) : `${monthLabel(next)} to ${monthLabel(addMonths(next, n - 1))}`)
  // One month chosen below, or else the span.
  const period = (l: Bill[]) => (month ? ahead(l, month, 1) : look(l, span)), shown = period(data), when = month ? monthLabel(month) : name(span)
  // What goes on each card, and what is paid by UPI or from an account, which has an empty name.
  const by = (w: string) => shown.filter(({ b }) => (b.card ? b.via || SOME_CARD : '') === w), ways = shown.some(({ b }) => b.card) ? [...new Set(shown.map(({ b }) => (b.card ? b.via || SOME_CARD : '')))].sort((x, y) => totalAhead(by(y)) - totalAhead(by(x))) : []
  const ideas = IDEAS.filter((i) => !every.some((b) => same(b.n, i.n)))
  const suggest = ideas.length > 0 && <div className="tags gap">{ideas.map((i) => <button key={i.n} className="btn" onClick={() => open((c) => <BillForm start={i} close={c} />)}>{i.n}</button>)}</div>

  if (!every.length) return <>{head}<section className="panel"><div className="empty"><h2>What do you pay again and again?</h2><p className="muted">Choose one to start, then enter its amount and next due date. Each one can have a tag for what it is for. You will see what is coming next month, and in 3 months, 6 months and a year.</p>{suggest}</div></section></>
  return (
    <div className="cast">
      {head}
      <div className="lanes duo">
        <div>
          <section className="panel">
            <p className="muted">Upcoming in {when}{tag !== null && `, ${tag || 'no tag'}`}</p><p className="answer num">{inr(totalAhead(shown))}</p>
            <div className="sumup">
              {SPANS.map(([n, label]) => <button key={n} className="li ahead" aria-pressed={!month && n === span} onClick={() => { setMonth(''); setSpan(n) }}><span><b>{label}</b><small>{n ? name(n) : `Still to pay in ${name(n)}`}</small></span><b className="num">{inr(totalAhead(look(data, n)))}</b></button>)}
              <div className="li"><div><b>Put aside each month</b><small>To cover all of them, the yearly ones too</small></div><b className="num">{inr0(each)}</b></div>
            </div>
          </section>
          <Panel className="late" title="Month by month">
            {Array.from({ length: 12 }, (_, i) => addMonths(next, i)).map((x) => {
              const l = ahead(data, x, 1)
              return <button key={x} className="li ahead" aria-pressed={x === month} onClick={() => { setMonth(x); scrollTo({ top: 0 }) }}><span><b>{monthLabel(x)}</b><small>{l.map((p) => p.b.n).join(', ') || 'Nothing to pay'}</small></span><b className="num">{inr(totalAhead(l))}</b></button>
            })}
          </Panel>
        </div>
        <div>
          <Panel title="What you pay" side={<span className="small muted">{when}</span>}>
            {!shown.length && <p className="muted">Nothing is due in {when}.</p>}
            {shown.map(({ b, days, t }) => <div className="li" key={b.id}><div><b>{b.n}</b><small>{days.length === 1 ? `Due on ${dayLabel(days[0])}` : `${days.length} payments of ${inr(b.a)}, first on ${dayLabel(days[0])}`}{b.card && `, on ${b.via || 'a credit card'}`}</small></div><b className="num">{inr(t)}</b></div>)}
          </Panel>
          {ways.length > 0 && <Panel title="Paid with" side={<span className="small muted">{when}</span>}>
            {ways.map((w) => <div className="li way" key={w}><Bank card={w || 'UPI'} type={w ? CREDIT : 'UPI'} /><div><b>{w || 'UPI or bank account'}</b><small>{by(w).map((p) => p.b.n).join(', ')}</small></div><b className="num">{inr(totalAhead(by(w)))}</b></div>)}
          </Panel>}
          {tags.length > 0 && <Panel title="Tags" side={tag === null ? <span className="small muted">{when}</span> : <div className="tagact">{tag && <button className="btn" onClick={() => open((c) => <BillTagForm tag={tag} then={(x) => setOnly(x || null)} close={c} />)}>Edit</button>}<button className="btn" onClick={() => setOnly(null)}>Show all</button></div>}>
            {[...tags, ...(loose ? [''] : [])].map((t) => {
              const l = every.filter((b) => (b.tag ?? '') === t)
              return <button key={t} className="li ahead" aria-pressed={t === tag} onClick={() => setOnly(t === tag ? null : t)}><span><b>{t || 'No tag'}</b><small>{l.map((b) => b.n).join(', ')}</small></span><b className="num">{inr(totalAhead(period(l)))}</b></button>
            })}
          </Panel>}
          <Panel title={tag === null ? 'All recurring payments' : tag || 'No tag'}>
            {list.map(({ b, turn }) => <Line key={b.id} b={b} turn={turn} />)}
            {done.length > 0 && <><p className="lab gap">All paid</p>{done.map(({ b }) => <Line key={b.id} b={b} turn={null} />)}</>}
            {suggest && <><p className="lab gap">Add one of these</p>{suggest}</>}
          </Panel>
        </div>
      </div>
    </div>
  )
}

function Line({ b, turn }: { b: Bill; turn: number | null }) {
  const { open } = useView(), left = turn === null ? 0 : b.times - turn
  return (
    <button className="li bill" onClick={() => open((c) => <BillForm bill={b} close={c} />)}>
      <span><b>{b.n}</b><small>{turn === null ? 'All paid' : `Next due on ${dayLabel(dayOf(b, turn))}`}</small>
        <small>{everyLabel(b.every)}{b.times > 0 && turn !== null ? `, ${left === 1 ? 'last payment' : `${left} payments left`}` : ''}{b.card ? `, ${b.via || 'credit card'}` : ''}{b.tag ? `, ${b.tag}` : ''}</small></span>
      <b className="num">{inr(b.a)}</b><Icon n="r" />
    </button>
  )
}
