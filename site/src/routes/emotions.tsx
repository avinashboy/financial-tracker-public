import { createFileRoute } from '@tanstack/react-router'
import { count, group, inr, inr0, pick, sum } from '../lib/format'
import { EMOTIONS, MONTHS } from '../lib/types'
import { Bars, Empty, Feeling, Feelings, Panel } from '../ui/bits'
import { useView } from '../ui/context'
import { Head } from '../ui/Head'

export const Route = createFileRoute('/emotions')({ component: Emotions, head: () => ({ meta: [{ title: 'Emotions | Financial Tracker' }] }) })

function Emotions() {
  const { book, m, d } = useView()
  const ex = pick(book, 'ex', m, d), total = sum(ex) || 1, pc = (a: number, b: number) => Math.round((a / b) * 100) + '%'
  if (!ex.length) return <><Head title="Emotions" /><section className="panel"><Empty k="ex" /></section></>
  const g = EMOTIONS.map((k) => { const v = ex.filter((e) => e.emo === k); return { k, v, t: sum(v) } })
  const split = (size: (x: (typeof g)[0]) => number, tip: (x: (typeof g)[0]) => string) => (
    <div className="split">{g.filter(size).map((x) => <i key={x.k} className={x.k} style={{ flex: size(x) }} data-tip={`${x.k}\n${tip(x)}`} />)}</div>
  )
  return (
    <>
      <Head title="Emotions" />
      <div className="emos">
        <Panel title="Share of your spending" side={<Feelings />}>
          <p className="small muted cap">By amount</p>{split((x) => x.t, (x) => `${inr(x.t)}, ${pc(x.t, total)}`)}
          <p className="small muted cap">By number of expenses</p>{split((x) => x.v.length, (x) => `${count(x.v.length)}, ${pc(x.v.length, ex.length)}`)}
        </Panel>
        <div className="three">{g.map((x) => (
          <section className={'panel ' + x.k} key={x.k}><h2><Feeling e={x.k} /></h2><p className="num big">{inr0(x.t)}</p>
            <p className="muted" style={{ marginBottom: 18 }}>{count(x.v.length)}, {pc(x.t, total)} of spending</p>
            <Bars rows={group(x.v, (e) => e.n && e.n[0].toUpperCase() + e.n.slice(1).toLowerCase()).slice(0, 6)} /></section>
        ))}</div>
        <Panel title="Mix of feelings each month" className="gap" side={<span className="small muted">By number of expenses</span>}>
          {MONTHS.map((n, i) => {
            const a = pick(book, 'ex', i + 1)
            return a.length > 0 && (
              <div className="mrow" key={n}><span className="small">{n.slice(0, 3)}</span><div className="split">{EMOTIONS.map((k) => {
                const c = a.filter((e) => e.emo === k).length
                return c > 0 && <i key={k} className={k} style={{ flex: c }} data-tip={`${n}, ${k}\n${c} of ${a.length}`} />
              })}</div></div>
            )
          })}
        </Panel>
      </div>
    </>
  )
}
