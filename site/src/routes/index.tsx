import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { budgetOf, group, inr0, mon, newest, pick, sum } from '../lib/format'
import { Bars, Empty, Feelings, Legend, Panel, Seg } from '../ui/bits'
import { Daily, Monthly, Squares } from '../ui/charts'
import { useView } from '../ui/context'
import { Rows } from '../ui/EntryTable'
import { Head } from '../ui/Head'
import { NextMonth } from '../ui/bills'
import { DueNow } from '../ui/owe'
import { Refresh } from '../ui/Refresh'

export const Route = createFileRoute('/')({ component: Dashboard })

function Dashboard() {
  const { book, y, m, d, hidden } = useView(), [by, setBy] = useState<'type' | 'card'>('type')
  const ex = pick(book, 'ex', m, d), month = d ? pick(book, 'ex', m) : ex, inc = pick(book, 'inc', m, d), spent = sum(ex), income = sum(inc)
  return (
    <>
      <Head title="Dashboard" action={<Refresh />} />
      <dl className="figs">
        <div><dt>Balance</dt><dd className="num">{inr0(income - spent)}</dd></div>
        <div><dt>Income</dt><dd className="num">{inr0(income)}</dd></div>
        <div><dt>Spent</dt><dd className="num">{inr0(spent)}</dd></div>
      </dl>
      {!hidden.has('forecast') && <NextMonth />}
      {!hidden.has('collect') && <DueNow />}
      {m > 0 && <Budget spent={sum(month)} />}
      <div className="dash">
        <div className="cb">
          <Panel title="How each expense felt" className="o1" side={<Feelings />}><Squares ex={month} /></Panel>
          <div className="two o3">
            <Panel title={`Income and spending in ${y}`} side={<Legend />}><Monthly /></Panel>
            <Panel title="How you paid" side={<Seg value={by} options={[['type', 'Type'], ['card', 'Card']]} onChange={setBy} />}><Bars cards={by === 'card'} rows={group(ex, (e) => e[by])} /></Panel>
          </div>
        </div>
        <div className="ca">
          <Daily />
          <Panel title={d ? `Expenses on ${d} ${mon(m)}` : 'Latest expenses'} className={d ? 'o4' : 'o4 latest'} side={<Link className="link" to="/expenses">See all</Link>}>
            {ex.length ? <Rows rows={[...ex].sort(newest).slice(0, d ? undefined : m ? 7 : 11)} k="ex" /> : <Empty k="ex" />}
          </Panel>
          <Panel title={d ? `Income on ${d} ${mon(m)}` : 'Latest income'} className="o4" side={<Link className="link" to="/income">See all</Link>}>
            {inc.length ? <Rows rows={[...inc].sort(newest).slice(0, d ? undefined : m ? 4 : 5)} k="inc" /> : <Empty k="inc" />}
          </Panel>
        </div>
      </div>
    </>
  )
}

function Budget({ spent }: { spent: number }) {
  const { book, m, budget } = useView(), b = budgetOf(book, m), left = b - spent, hit = left <= 0
  if (!b) {
    return <section className="panel budget none"><div><h2>Budget for {mon(m)}</h2><p className="muted">Set an amount and get an email when you reach it.</p></div><button className="btn" onClick={budget}>Set budget</button></section>
  }
  return (
    <section className={'panel budget' + (hit ? ' hit' : '')}>
      <div className="ph"><h2>Budget for {mon(m)}</h2><button className="btn" onClick={budget}>Change</button></div>
      <div className="track" role="progressbar" aria-label="Budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(Math.floor((spent / b) * 100), 100)} aria-valuetext={`${inr0(spent)} of ${inr0(b)}`}><b style={{ width: Math.min((spent / b) * 100, 100) + '%' }} /></div>
      <div className="bl"><p><b className="num">{inr0(spent)}</b> <span className="muted">spent of {inr0(b)}</span></p>
        <p className="st">{hit ? <>You have reached your budget{left < 0 && <>, over by <b className="num">{inr0(-left)}</b></>}</> : <><b className="num">{inr0(left)}</b> left, {Math.floor((spent / b) * 100)}% used</>}</p></div>
    </section>
  )
}
