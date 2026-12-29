import { createFileRoute } from '@tanstack/react-router'
import { group, inr0, pick, sum } from '../lib/format'
import { PEOPLE, type Entry } from '../lib/types'
import { Bars, Legend, Panel, vars } from '../ui/bits'
import { useView } from '../ui/context'
import { Head } from '../ui/Head'

export const Route = createFileRoute('/tags')({ component: Tags, head: () => ({ meta: [{ title: 'Tags | Financial Tracker' }] }) })

function Tags() {
  const { book, m, d } = useView(), ex = pick(book, 'ex', m, d), inc = pick(book, 'inc', m, d)
  const person = (e: Entry) => PEOPLE.includes(e.tag)
  const people = PEOPLE.map((t) => ({ t, out: sum(ex.filter((e) => e.tag === t)), in: sum(inc.filter((e) => e.tag === t)) })).filter((x) => x.out || x.in).sort((a, b) => b.out + b.in - a.out - a.in)
  const top = Math.max(1, ...people.flatMap((p) => [p.out, p.in]))
  const line = (label: string, v: number, c: string) => (
    <div className="bar" style={vars({ '--c': `var(--${c})` })}><span className="small muted">{label}</span><span className="num small">{inr0(v)}</span><i>{v > 0 && <b style={{ width: (v / top) * 100 + '%' }} />}</i></div>
  )
  return (
    <>
      <Head title="Tags" />
      <div className="tagp">
        <Panel title="People" side={<Legend income="Received from them" spent="Spent on them" />}>
          {people.length ? people.map((p) => <div className="person" key={p.t}><b>{p.t}</b><div className="bars">{line('Received', p.in, 'income')}{line('Spent', p.out, 'spent')}</div></div>) : <p className="muted">No entries tagged with a person.</p>}
        </Panel>
        <div className="two">
          <Panel title="Other spending tags"><Bars rows={group(ex.filter((e) => !person(e)), (e) => e.tag)} /></Panel>
          <Panel title="Other income tags"><Bars rows={group(inc.filter((e) => !person(e)), (e) => e.tag)} color="income" /></Panel>
        </div>
      </div>
    </>
  )
}
