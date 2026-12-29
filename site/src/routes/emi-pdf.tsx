import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { readEmiPdf } from '../source'
import { addRead, fromRead, type Emi } from '../lib/emi'
import { inr, todayKey } from '../lib/format'
import { same, type EmiRead } from '../lib/types'
import { Panel } from '../ui/bits'
import { useView } from '../ui/context'
import { EmiForm, useEmis } from '../ui/emi'
import { explain } from '../ui/data'
import { Head } from '../ui/Head'
import { dayLabel } from '../ui/owe-fields'
import { ReadPdf } from '../ui/read-pdf'
import { RecurringBones } from '../ui/skeleton'

export const Route = createFileRoute('/emi-pdf')({
  /** id is a saved EMI that the PDF adds to. */
  validateSearch: (s: Record<string, unknown>): { id?: string } => ({ id: typeof s.id === 'string' ? s.id : undefined }),
  component: EmiPdf, head: () => ({ meta: [{ title: 'Read an EMI PDF | Financial Tracker' }] }),
})

function EmiPdf() {
  const { id } = Route.useSearch(), { ready, emis, error } = useEmis(), emi = emis.find((e) => e.b.id === id)
  const head = <Head title={id ? 'Add a PDF to an EMI' : 'Read an EMI PDF'} period={false} action={<Link className="btn" to="/emi">All EMIs</Link>} />
  if (id && !emi) return <>{head}{ready || error ? <section className="panel"><p className="muted">{error ? explain(error) : 'This EMI is no longer in your sheet.'}</p></section> : <RecurringBones />}</>
  return <>
    {head}
    <ReadPdf key={id ?? ''} many title={emi ? `Choose more PDFs for ${emi.b.n}` : 'Choose the PDFs of your EMI or loan'}
      text={`${emi ? 'What they say is added to this EMI, and you check it before it is saved.' : 'A loan letter, a repayment schedule or a card statement with EMIs on it. If you have more than one for the same EMI, choose them together.'} They open in this browser. Black out your name, address and account number first. Only the pages you approve are sent to the AI. The PDFs are not kept.`}
      read={(pages) => readEmiPdf({ data: { pages } })} result={(found, back) => <Found found={found} emi={emi} back={back} />} />
  </>
}

/** What the AI found. Each one is checked in the form before it is saved. */
function Found({ found, emi, back }: { found: EmiRead[]; emi?: Emi; back: () => void }) {
  const { book, open } = useView(), { emis } = useEmis(), [added, setAdded] = useState<number[]>([]), navigate = useNavigate()
  return <>
    <Panel title="What the AI read">
      <p className="muted">{found.length ? emi ? `Choose the one that is ${emi.b.n}. Nothing is saved yet.` : 'Compare each one with your PDF, then add it. Nothing is saved yet.' : 'No EMI was found on these pages. Go back and send other pages, or add it yourself.'}</p>
      {found.map((r, i) => {
        const s = fromRead(r, book.cards.filter((c) => c.type === 'Credit card'), todayKey()), done = added.includes(i), over = s.left === '0'
        const have = !emi && !done && emis.some((e) => same(e.b.n, s.n))
        return <div className="li" key={i}><div><b>{s.n || 'EMI without a name'}</b><small>{[s.left ? (over ? 'All paid' : `${s.left}${s.total ? ` of ${s.total}` : ''} months left`) : 'Months left not found', s.day ? !over && `next on ${dayLabel(s.day)}` : 'due date not found', s.via && `on ${s.via}`].filter(Boolean).join(', ')}</small>{r.loan !== null && <small>Loan of {inr(r.loan)}{r.rate !== null && `, ${r.rate}% interest a month`}{!!r.gst && `, ${r.gst}% GST on it`}{r.fee !== null && `, fee ${inr(r.fee)}`}</small>}{have && <small>You already have an EMI with this name. To add this to it, open it and select Add a PDF.</small>}</div>
          <b className="num">{r.a ? inr(r.a) : 'No amount'}</b>{emi ? <button className="btn" aria-label={`Check and update with ${s.n || 'this EMI'}`} onClick={() => open((c) => <EmiForm emi={emi} start={addRead(r, s, emi.b)} added={() => void navigate({ to: '/emi' })} close={c} />)}>Check and update</button> : done ? <span className="muted small">Added</span> : <button className="btn" aria-label={`Check and add ${s.n || 'this EMI'}`} onClick={() => open((c) => <EmiForm start={over ? { ...s, left: '' } : s} added={() => setAdded((l) => [...l, i])} close={c} />)}>Check and add</button>}</div>
      })}
      <div className="act gap"><button className="btn" onClick={back}>Back to the PDF</button>{added.length > 0 ? <Link className="btn primary" to="/emi">See your EMIs</Link> : !found.length && !emi && <button className="btn primary" onClick={() => open((c) => <EmiForm close={c} />)}>Add an EMI</button>}</div>
    </Panel>
  </>
}
