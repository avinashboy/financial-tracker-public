import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { readStatement } from '../source'
import { inr } from '../lib/format'
import { Bank } from '../ui/bank'
import { Panel } from '../ui/bits'
import { explain, useStatements } from '../ui/data'
import { Head } from '../ui/Head'
import { Icon } from '../ui/Icon'
import { dayLabel } from '../ui/owe-fields'
import { ReadPdf } from '../ui/read-pdf'
import { CheckBones, SavedBones } from '../ui/skeleton'
import { NewStatement, StatementCheck } from '../ui/statement'

export const Route = createFileRoute('/statement')({
  validateSearch: (s: Record<string, unknown>): { id?: string } => ({ id: typeof s.id === 'string' ? s.id : undefined }),
  component: StatementPage, head: () => ({ meta: [{ title: 'Check a statement | Financial Tracker' }] }),
})

/** A credit card statement: hide the private parts, have it read, and compare it with the card's own expenses. */
function StatementPage() {
  const { id } = Route.useSearch(), saved = useStatements(), one = saved.data?.find((s) => s.id === id)
  const back = <Link className="btn" to={id ? '/statement' : '/forecast'}>{id ? 'All statements' : 'Card forecast'}</Link>
  const head = <Head title="Check a statement" period={false} action={back} />
  if (!id) return <>{head}<Start /></>
  return <div className="cast">{head}{one ? <StatementCheck s={one} /> : saved.isPending ? <CheckBones /> : <section className="panel"><p className="muted">{saved.error ? explain(saved.error) : 'This statement is no longer in your sheet.'}</p></section>}</div>
}

function Start() {
  const { data, isPending } = useStatements(), saved = data ?? [], navigate = useNavigate()
  return <ReadPdf title="Choose your credit card statement" text="It opens in this browser. Black out your name, address and card number first. Only the pages you approve are sent to the AI." read={(pages) => readStatement({ data: { pages } })}
    result={(read, back) => <NewStatement read={read} back={back} done={(id) => void navigate({ to: '/statement', search: { id } })} />}
    aside={isPending ? <SavedBones /> : saved.length > 0 && <Panel title="Saved statements">
        {[...saved].sort((a, b) => b.made.localeCompare(a.made)).map((s) => <button key={s.id} className="li bill" onClick={() => void navigate({ to: '/statement', search: { id: s.id } })}><Bank card={s.card} type="Credit card" /><span><b>{s.card}</b><small>Bill of {dayLabel(s.made)}</small></span><b className="num">{inr(s.total)}</b><Icon n="r" /></button>)}
      </Panel>} />
}
