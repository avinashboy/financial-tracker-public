import { useEffect, useMemo, useState, type PointerEvent, type ReactNode } from 'react'
import { findPrivate, findWords, flatten, makePdf, SEND, type Box, type Page } from '../lib/pdf'
import { AiKeyForm, useAiKey } from './ai'
import { useView } from './context'
import { Form } from './forms'

interface Sheet { boxes: Box[]; out: boolean }
const places = (n: number) => `${n} ${n === 1 ? 'place' : 'places'}`

/** Shown for as long as the AI has the pages. The time counts up, so it is clear that something is happening. */
function Waiting({ pages }: { pages: number }) {
  const [start] = useState(() => Date.now()), [now, setNow] = useState(start)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const s = Math.max(0, Math.floor((now - start) / 1000))
  return (
    <div className="waiting">
      <i className="spin" aria-hidden="true" />
      <p role="status"><b>Waiting for the AI to read {pages} {pages === 1 ? 'page' : 'pages'}</b><small>{s < 90 ? 'This usually takes a minute or two. Keep this page open.' : 'Still reading. A long PDF can take up to 4 minutes. Keep this page open.'}</small></p>
      <span className="num" aria-hidden="true">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>
    </div>
  )
}

/** The pages of a PDF, to draw black boxes on. Nothing leaves the browser until the pages are approved. */
export function HideDetails({ pages, busy, more, sending, error, send, close }: { pages: Page[]; /** Another PDF is being opened. */ busy?: boolean; /** The button that adds another PDF. */ more?: ReactNode; sending: boolean; error: string; send: (pictures: string[]) => void; close: () => void }) {
  const { open } = useView(), key = useAiKey().data
  const start = useMemo(() => pages.map((p): Sheet => ({ boxes: findPrivate(p), out: false })), [pages])
  const [past, setPast] = useState<Sheet[][]>([start]), now = start.map((s, i) => past[past.length - 1][i] ?? s) // pages of a PDF added later start as they were found
  const files = new Set(pages.map((p) => p.file)).size
  const found = start.reduce((t, s) => t + s.boxes.length, 0), text = pages.some((p) => p.lines.length)
  const [words, setWords] = useState(''), [note, setNote] = useState(''), [drawing, setDrawing] = useState(true), [making, setMaking] = useState(false), [sent, setSent] = useState(0)
  const change = (next: Sheet[]) => setPast([...past, next])
  const edit = (i: number, f: (s: Sheet) => Sheet) => change(now.map((s, k) => (k === i ? f(s) : s)))
  const hide = () => {
    const more = pages.map((p) => findWords(p, words)), n = more.reduce((t, b) => t + b.length, 0)
    if (words.replace(/\s/g, '').length < 2) return setNote('Type at least 2 letters.')
    if (!n) return setNote(`“${words.trim()}” was not found as text. Draw a box over it.`)
    change(now.map((s, i) => ({ ...s, boxes: [...s.boxes, ...more[i]] })))
    setNote(`Hidden in ${places(n)}.`)
    setWords('')
  }
  const kept = () => flatten(pages.flatMap((page, i) => (now[i].out ? [] : [{ page, boxes: now[i].boxes }])))
  const save = async () => {
    const url = URL.createObjectURL(makePdf(await kept())), a = document.createElement('a')
    a.href = url
    a.download = 'details-hidden.pdf'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
  const left = now.filter((s) => !s.out).length, none = !left
  /** The first page that goes, and every one after it if all is set. */
  const drop = (from: number, all: boolean) => change(now.map((s, i) => (i === from || (all && i > from) ? { ...s, out: true } : s)))
  const approve = async () => {
    setMaking(true)
    try {
      const made = (await kept()).map((p) => p.url)
      open((c) => <Approve pictures={made} close={c} send={() => { c(); setSent(made.length); send(made) }} />)
    } finally {
      setMaking(false)
    }
  }
  // Without a key, the form for it comes first, so nothing on this page is lost.
  const read = () => (key?.saved === null ? open((c) => <AiKeyForm close={c} then={() => void approve()} />) : void approve())
  return (
    <div className="hide">
      <section className="panel">
        <h2>Black out your private details</h2>
        <p className="muted">{found ? `${places(found)} that look like a card number, phone number or email are already covered. ` : ''}Drag over your name, address and anything else to cover it. Select a box to remove it.</p>
        {pages.length > 1 && <p className="muted">Remove pages that are not needed, such as terms, offers and updates from the bank.</p>}
        {text ? <form className="words" onSubmit={(e) => { e.preventDefault(); hide() }}>
          <label><span>Cover a word on every page, such as your name</span><input className="field" autoComplete="off" value={words} onChange={(e) => { setWords(e.target.value); setNote('') }} /></label><button className="btn">Cover</button>
        </form> : <p className="muted">This PDF is a scan, so words in it cannot be found. Draw every box yourself.</p>}
        <p className="small muted" role="status">{note}</p>
      </section>
      <div className="tools">
        <button className="btn" disabled={sending || busy} onClick={close}>Close</button>
        <button className="btn" disabled={past.length < 2 || sending} onClick={() => setPast(past.slice(0, -1))}>Undo</button>
        <button className="btn touch" aria-pressed={drawing} onClick={() => setDrawing(!drawing)}>{drawing ? 'Stop drawing to scroll' : 'Draw boxes'}</button>
        {more}
        <span className="small muted">{left} of {pages.length} {pages.length === 1 ? 'page' : 'pages'}</span>
        <button className="btn" disabled={none} onClick={() => void save()}>Save PDF</button>
        <button className="btn primary" disabled={none || sending || busy || making || left > SEND} onClick={read}>{sending ? 'Reading' : making ? 'Preparing' : 'Read with AI'}</button>
        {sending ? <Waiting pages={sent} /> : error && <p className="err" role="alert">{error}</p>}
      </div>
      {left > SEND && <p className="panel" role="status">The AI can read up to {SEND} pages. Remove {left - SEND} more to use it.</p>}
      <div className="pages">{pages.map((p, i) => <OnePage key={i} n={i + 1} of={pages.length} page={p} file={files > 1 ? p.file : undefined} sheet={now[i]} drawing={drawing} edit={(f) => edit(i, f)} remove={() => drop(i, false)} rest={now.slice(i + 1).some((s) => !s.out) ? () => drop(i + 1, true) : undefined} />)}</div>
    </div>
  )
}

function OnePage({ n, of, page, file, sheet, drawing, edit, remove: takeOut, rest }: { n: number; of: number; page: Page; file?: string; sheet: Sheet; drawing: boolean; edit: (f: (s: Sheet) => Sheet) => void; remove: () => void; /** Removes every page after this one, if there is one left. */ rest?: () => void }) {
  const [from, setFrom] = useState<{ x: number; y: number }>(), [to, setTo] = useState<{ x: number; y: number }>()
  const at = (e: PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(), part = (v: number) => Math.min(1, Math.max(0, v)); return { x: part((e.clientX - r.left) / r.width), y: part((e.clientY - r.top) / r.height) } }
  const box = from && to && { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(from.x - to.x), h: Math.abs(from.y - to.y) }
  const stop = () => { setFrom(undefined); setTo(undefined) }
  const up = () => {
    // A press without a drag removes the box under it, if there is one.
    if (box && box.w > 0.004 && box.h > 0.003) edit((s) => ({ ...s, boxes: [...s.boxes, box] }))
    else if (from) { const hit = sheet.boxes.findLastIndex((b) => from.x >= b.x && from.x <= b.x + b.w && from.y >= b.y && from.y <= b.y + b.h); if (hit >= 0) remove(hit) }
    stop()
  }
  const remove = (i: number) => edit((s) => ({ ...s, boxes: s.boxes.filter((_, k) => k !== i) }))
  const style = (b: Box) => ({ left: b.x * 100 + '%', top: b.y * 100 + '%', width: b.w * 100 + '%', height: b.h * 100 + '%' })
  return (
    <section className={sheet.out ? 'pdfpage out' : 'pdfpage'} aria-label={`Page ${n}`}>
      <div className="ph"><h2>Page {n} of {of}{sheet.out && ' removed'}{file && <small>{file}</small>}</h2>{sheet.out ? <button className="btn" aria-label={`Put back page ${n}`} onClick={() => edit((s) => ({ ...s, out: false }))}>Put back</button>
        : of > 1 && <div className="act">{rest && <button className="btn" aria-label={`Remove all pages after page ${n}`} onClick={rest}>Remove all after</button>}<button className="btn danger" aria-label={`Remove page ${n}`} onClick={takeOut}>Remove page</button></div>}</div>
      {!sheet.out && <div className={drawing ? 'paper on' : 'paper'} onPointerDown={(e) => { if (!drawing || e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setFrom(at(e)); setTo(at(e)) }}
        onPointerMove={(e) => { if (from) setTo(at(e)) }} onPointerUp={up} onPointerCancel={stop}>
        <img src={page.image} alt="" draggable={false} style={{ aspectRatio: `${page.width} / ${page.height}` }} />
        {sheet.boxes.map((b, i) => <button key={i} type="button" className="blackbox" style={style(b)} aria-label={`Remove box ${i + 1} on page ${n}`} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'Delete') { e.preventDefault(); remove(i) } }} />)}
        {box && <i className="blackbox" style={style(box)} />}
      </div>}
    </section>
  )
}

/** Shows the very pictures that will be sent. */
function Approve({ pictures, send, close }: { pictures: string[]; send: () => void; close: () => void }) {
  return (
    <Form title={`Send ${pictures.length} ${pictures.length === 1 ? 'page' : 'pages'} to the AI?`} onSubmit={send} close={close} buttons={<><button type="button" className="btn" onClick={close}>Go back</button><button className="btn primary">Send</button></>}>
      <p className="muted small">This is exactly what will be sent, through OpenRouter. What is under a black box is not in it. Check that your name, address and card number are covered on every page.</p>
      <div className="proof">{pictures.map((p, i) => <img key={i} src={p} alt={`Page ${i + 1} as it will be sent`} />)}</div>
    </Form>
  )
}
