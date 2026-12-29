import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { inr } from '../lib/format'
import type { Owed } from '../lib/types'
import { Panel } from '../ui/bits'
import { useView } from '../ui/context'
import { explain, useOwed } from '../ui/data'
import { Head } from '../ui/Head'
import { isDue, OweForm, useReceive } from '../ui/owe'
import { dayLabel, monthLabel } from '../ui/owe-fields'
import { CollectBones } from '../ui/skeleton'

export const Route = createFileRoute('/collect')({ component: Collect, head: () => ({ meta: [{ title: 'Collect | Financial Tracker' }] }) })

/** Money other people still have to pay back. Ticking it adds it to this month's income. */
function Collect() {
  const { open } = useView(), { data, error, refetch } = useOwed(), [more, setMore] = useState(10)
  const all = data ?? [], waiting = all.filter((c) => !c.got).sort((a, b) => a.due.localeCompare(b.due) || a.on.localeCompare(b.on))
  const due = waiting.filter(isDue), later = waiting.filter((c) => !isDue(c)), got = all.filter((c) => c.got).sort((a, b) => b.got.localeCompare(a.got))
  const add = () => open((c) => <OweForm close={c} />)
  const sum = (l: Owed[]) => <b className="num">{inr(l.reduce((t, c) => t + c.a, 0))}</b>
  return (
    <>
      <Head title="Collect" period={false} action={<button className="btn primary add" onClick={add}>Add</button>} />
      <p className="muted back">Tick someone when they pay you. The money is added to this month's income.</p>
      {!data ? (error ? <section className="panel"><div className="empty"><p className="muted">{explain(error)}</p><button className="btn" onClick={() => void refetch()}>Try again</button></div></section> : <CollectBones />) : (
        <div className="acts">
          <div>
            {!waiting.length && <section className="panel"><div className="empty"><p className="muted">Nobody owes you anything. When you add an expense for someone, tick "Collect this money back".</p><button className="btn" onClick={add}>Add money to collect</button></div></section>}
            {due.length > 0 && <Panel title="Collect now" side={sum(due)}>{due.map((c) => <Line key={c.id} c={c} />)}</Panel>}
            {later.length > 0 && <Panel title="Next month and later" side={sum(later)}>{later.map((c) => <Line key={c.id} c={c} />)}</Panel>}
          </div>
          <Panel title="Received">
            {!got.length && <p className="muted">Nothing yet.</p>}
            {got.slice(0, more).map((c) => <Line key={c.id} c={c} />)}
            {got.length > more && <button className="btn gap" onClick={() => setMore(more + 30)}>Show more</button>}
          </Panel>
        </div>
      )}
    </>
  )
}

function Line({ c }: { c: Owed }) {
  const { open } = useView(), { receive, moveBack } = useReceive()
  const text = <><b>{c.tag}</b><small>{c.n}, {dayLabel(c.on)}</small><small>{c.got ? `Received on ${dayLabel(c.got)}` : `Collect in ${monthLabel(c.due)}`}</small></>
  return (
    <div className={c.got ? 'li owe got' : 'li owe'}>
      <input type="checkbox" checked={!!c.got} onChange={() => (c.got ? moveBack(c) : receive(c))} aria-label={`${c.tag} paid ${inr(c.a)} for ${c.n}`} />
      {c.got ? <div>{text}</div> : <button className="who" onClick={() => open((x) => <OweForm owed={c} close={x} />)}>{text}</button>}
      <b className="num">{inr(c.a)}</b>
    </div>
  )
}
