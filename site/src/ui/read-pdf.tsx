import { useEffect, useState, type DragEvent, type ReactNode } from 'react'
import { Locked, openPdf, PAGES, prepare, TooLong, type Page } from '../lib/pdf'
import { explain } from './data'
import { HideDetails } from './pdf'

interface Chosen { name: string; bytes: Uint8Array }

/** Choosing a PDF, covering what is private and having the rest read. many lets several PDFs be read together. aside is shown beside the first step, and result once there is an answer. */
export function ReadPdf<T>({ title, text, read: ask, result, aside, many }: { title: string; text: string; many?: boolean; read: (pages: string[]) => Promise<T>; result: (read: T, back: () => void) => ReactNode; aside?: ReactNode }) {
  const [queue, setQueue] = useState<Chosen[]>([]), [locked, setLocked] = useState(false), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [over, setOver] = useState(false)
  const [pages, setPages] = useState<Page[]>(), [read, setRead] = useState<{ answer: T }>(), [sending, setSending] = useState(false)
  // Load what opens a PDF now, so choosing one works without the internet.
  useEffect(() => { prepare().catch(() => {}) }, [])

  /** Opens the PDFs one after the other and adds their pages to the ones already here. It stops at one with a password, and goes on once that is entered. */
  const open = async (list: Chosen[], word: string) => {
    let got = pages ?? [], bad = ''
    const show = () => { if (got.length) setPages(got) }
    setBusy(true)
    setError('')
    try {
      for (; list.length; list = list.slice(1), word = '') {
        const { name, bytes } = list[0]
        try {
          const more = await openPdf(bytes, word)
          if (got.length + more.length > PAGES) throw new TooLong()
          got = [...got, ...more.map((p) => ({ ...p, file: name }))]
        } catch (err) {
          if (err instanceof Locked) { show(); setQueue(list); setPassword(''); setLocked(true); return setError(err.wrong ? 'That password does not open this PDF.' : bad) }
          bad = err instanceof TooLong ? (got.length ? `${name} was not added. All the PDFs together can have up to ${PAGES} pages.` : `This PDF has more than ${PAGES} pages. Choose a shorter one, or save only the pages you need as a new PDF.`) : `${name} could not be opened. Choose a PDF.`
        }
      }
      show()
      setQueue([])
      setPassword('')
      setLocked(false)
      setError(bad)
    } finally {
      setBusy(false)
    }
  }
  const choose = async (files: File[]) => {
    if (!files.length || busy) return
    void open(await Promise.all((many ? files : files.slice(0, 1)).map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))), '')
  }
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); void choose([...e.dataTransfer.files]) }
  const skip = () => { const rest = queue.slice(1); setLocked(false); setQueue([]); setPassword(''); setError(''); if (rest.length) void open(rest, '') }
  const input = <input type="file" accept="application/pdf,.pdf" multiple={many} disabled={busy || sending} onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; void choose(files) }} />
  const unlock = locked && queue.length > 0 && <form onSubmit={(e) => { e.preventDefault(); if (password) void open(queue, password) }}>
    <h2>This PDF has a password</h2>{many && <p>{queue[0].name}</p>}<p className="muted">It is used only in this browser, to open the file. It is not sent or saved.</p>
    <label><span>Password</span><input className="field" type="password" autoComplete="off" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} /></label>
    <p className="err" role="alert">{error}</p>
    <div className="act"><button type="button" className="btn" disabled={busy} onClick={skip}>{pages || queue.length > 1 ? 'Skip this PDF' : 'Cancel'}</button><button className="btn primary" disabled={!password || busy}>{busy ? 'Opening' : 'Open'}</button></div>
  </form>
  const send = async (pictures: string[]) => {
    setSending(true)
    setError('')
    try {
      setRead({ answer: await ask(pictures) })
      scrollTo({ top: 0 })
    } catch (err) {
      setError(explain(err))
    } finally {
      setSending(false)
    }
  }

  // The pages stay on the page while the result is shown. Otherwise the boxes would be gone after going back, and the next send would show what they covered.
  if (pages) return <>
    {read && <div className="cast">{result(read.answer, () => setRead(undefined))}</div>}
    {unlock && <section className="panel drop">{unlock}</section>}
    <div hidden={!!read || !!unlock}><HideDetails pages={pages} busy={busy} more={many && <label className={busy || sending ? 'btn off' : 'btn'}>{busy ? 'Opening' : 'Add another PDF'}{input}</label>} sending={sending} error={error} send={send} close={() => { setPages(undefined); setError('') }} /></div>
  </>
  return (
    <div className={aside ? 'cast lanes duo' : 'cast'}>
      <section className={over ? 'panel drop over' : 'panel drop'} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}>
        {unlock || <>
          <h2>{title}</h2>
          <p className="muted">{text}</p>
          <label className="btn primary">{busy ? 'Opening' : many ? 'Choose PDFs' : 'Choose a PDF'}{input}</label>
          <p className="err" role="alert">{error}</p>
        </>}
      </section>
      {aside}
    </div>
  )
}
