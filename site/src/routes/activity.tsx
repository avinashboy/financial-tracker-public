import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { getActivity, getAgentLog } from '../source'
import { useBackup } from '../ui/backup'
import { date, inr, mon } from '../lib/format'
import { Panel } from '../ui/bits'
import { useView } from '../ui/context'
import { explain, jobs } from '../ui/data'
import { Head } from '../ui/Head'
import { RowBones } from '../ui/skeleton'

export const Route = createFileRoute('/activity')({ component: Activity, head: () => ({ meta: [{ title: 'Activity | Financial Tracker' }] }) })

const when = (ms: number) => new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

function Activity() {
  const { y, save, toast } = useView(), [more, setMore] = useState(30), waiting = useBackup().waiting
  const book = useQuery({ queryKey: ['activity', y], queryFn: () => getActivity({ data: { year: y } }) })
  const agents = useQuery({ queryKey: ['agent-log'], queryFn: () => getAgentLog() })
  const wait = (q: { isPending: boolean; error: Error | null }) => q.isPending ? <RowBones n={4} /> : q.error ? <p className="li muted">{explain(q.error)}</p> : null
  const trash = book.data?.trash ?? [], history = book.data?.history ?? []
  return (
    <>
      <Head title="Activity" period={false} />
      <p className="muted back"><Link className="link" to="/settings">Back to Settings</Link></p>
      <div className="acts">
        <Panel title={`Changes in ${y}`}>
          {waiting > 0 && <p className="muted small">Changes that are not backed up yet are not listed here.</p>}
          {wait(book)}
          {book.data && !history.length && <p className="muted">No changes yet. Anything added, changed or deleted from now on is listed here with who did it.</p>}
          {history.slice(0, more).map((h, i) => (
            <div className="li act-row" key={i}>
              <div><b>{h.action}</b> <span className="muted small">by {h.by}</span>
                {h.now && <p>{h.now}</p>}{h.before && <p className={h.now ? 'muted small' : 'muted'}>{h.now ? 'Before: ' : ''}{h.before}</p>}</div>
              <span className="small muted num">{when(h.at)}</span>
            </div>
          ))}
          {history.length > more && <button className="btn gap" onClick={() => setMore(more + 50)}>Show more</button>}
        </Panel>
        <div>
          <Panel title="Recently deleted">
            {wait(book)}
            {book.data && !trash.length && <p className="muted">Nothing here. Deleted entries wait 30 days before they are gone for good.</p>}
            {trash.map((t) => (
              <div className="li" key={t.entry.id}>
                <div><b>{t.entry.n || 'No name'}</b> <span className="num">{inr(t.entry.a)}</span><p className="small muted">{t.entry.k === 'ex' ? 'Expense' : 'Income'}, {t.entry.d} {mon(t.entry.m)}. Deleted by {t.by}. Gone for good on {date(t.until)}.</p></div>
                <button className="btn" onClick={() => { save(jobs.restore(y, t.entry)); toast(`Restored ${t.entry.n}`) }}>Restore</button>
              </div>
            ))}
          </Panel>
          <Panel title="Agent requests" className="gap">
            {wait(agents)}
            {agents.data && !agents.data.length && <p className="muted">No coding agent has connected yet.</p>}
            {agents.data?.slice(0, 50).map((a, i) => (
              <div className="li act-row" key={i}><div><b>{a.agent}</b> <span className="muted small">with {a.token}</span><p className="small muted">{a.tool === 'Connected' ? 'Connected' : `Used ${a.tool}`}{a.result !== 'ok' && ', refused'}</p></div><span className="small muted num">{when(a.at)}</span></div>
            ))}
          </Panel>
        </div>
      </div>
    </>
  )
}
