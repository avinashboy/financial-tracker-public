import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { count, inr, inr0, mon, type Group } from '../lib/format'
import { calm, Spring } from '../lib/spring'
import { EMOTIONS, type Emotion, type Kind } from '../lib/types'
import { Bank } from './bank'
import { useView } from './context'
import { Icon } from './Icon'

export const vars = (v: Record<string, string | number>) => v as CSSProperties
export const Options = ({ of }: { of: readonly string[] }) => of.map((x) => <option key={x}>{x}</option>)
export const Feeling = ({ e }: { e: Emotion }) => <span className={'key ' + e}><i />{e}</span>
export const Feelings = () => <div className="legend">{EMOTIONS.map((e) => <Feeling key={e} e={e} />)}</div>
export const Legend = ({ income = 'Income', spent = 'Spent' }: { income?: string | null; spent?: string }) => (
  <div className="legend">
    {income && <span className="key" style={vars({ '--c': 'var(--income)' })}><i />{income}</span>}
    <span className="key" style={vars({ '--c': 'var(--spent)' })}><i />{spent}</span>
  </div>
)

export function Panel({ title, side, className = '', id, children }: { title: string; side?: ReactNode; className?: string; id?: string; children: ReactNode }) {
  return <section className={'panel ' + className} id={id}><div className="ph"><h2>{title}</h2>{side}</div>{children}</section>
}

export function Bars({ rows, color, cards }: { rows: Group[]; color?: string; cards?: boolean }) {
  const top = Math.max(...rows.map((r) => r.t), 1)
  if (!rows.length) return <p className="muted">Nothing to show yet.</p>
  return (
    <div className="bars" style={color ? vars({ '--c': `var(--${color})` }) : undefined}>
      {rows.map((r) => (
        <div className="bar" key={r.k} data-tip={`${r.k}\n${inr(r.t)}, ${count(r.v.length)}`}>
          <span>{cards && <Bank card={r.k} type={r.v[0].type} />}{r.k}</span><span className="num">{inr0(r.t)}</span><i>{r.t > 0 && <b style={{ width: (r.t / top) * 100 + '%' }} />}</i>
        </div>
      ))}
    </div>
  )
}

export function Empty({ k }: { k: Kind }) {
  const { y, m, d, add } = useView()
  return (
    <div className="empty">
      <p className="muted">No {k === 'ex' ? 'expenses' : 'income'} for {d ? d + ' ' : ''}{m ? mon(m) + ' ' : ''}{y}.</p>
      <button className="btn" onClick={() => add(k)}>Add {k === 'ex' ? 'an expense' : 'income'}</button>
    </div>
  )
}

/** The highlight slides from where it was to the new choice. */
export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const box = useRef<HTMLDivElement>(null), thumb = useRef<HTMLElement>(null), springs = useRef<[Spring, Spring]>(null)
  useLayoutEffect(() => {
    const on = box.current!.querySelector<HTMLElement>('[aria-pressed=true]')!, first = !springs.current
    springs.current ??= [
      new Spring(0, (x) => { if (thumb.current) thumb.current.style.transform = `translateX(${x}px)` }),
      new Spring(0, (w) => { if (thumb.current) thumb.current.style.width = w + 'px' }),
    ]
    const [x, w] = springs.current
    if (first || calm()) { x.set(on.offsetLeft); w.set(on.offsetWidth) }
    else { x.to(on.offsetLeft, { eps: 0.1, response: 0.32 }); w.to(on.offsetWidth, { eps: 0.1, response: 0.32 }) }
  }, [value])
  return (
    <div className="seg" ref={box} style={{ justifySelf: 'start' }}><i className="thumb" ref={thumb} />
      {options.map(([v, label]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{label}</button>)}
    </div>
  )
}

/** Shows the data-tip text of whatever is pointed at or focused. */
export function Tip() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const tip = ref.current!, ac = new AbortController(), o = { signal: ac.signal, passive: true }
    const hide = () => { tip.style.opacity = '0' }
    const show = (t: HTMLElement) => {
      tip.textContent = t.dataset.tip!
      const r = t.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight
      tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'
      tip.style.top = (r.top - h - 8 < 8 ? Math.min(r.bottom + 8, innerHeight - h - 8) : r.top - h - 8) + 'px'
      tip.style.opacity = '1'
    }
    const find = (e: Event) => (e.target as Element).closest?.<HTMLElement>('[data-tip]')
    document.addEventListener('pointerover', (e) => { const t = find(e); if (t) show(t); else hide() }, o)
    document.addEventListener('focusin', (e) => { const t = find(e); if (t?.matches(':focus-visible')) show(t); else hide() }, o)
    addEventListener('scroll', hide, o)
    document.addEventListener('touchstart', () => {}, o) // lets pressed states show on iOS
    return () => ac.abort()
  }, [])
  return <div id="tip" aria-hidden="true" ref={ref} />
}

export interface ToastState { text: string; undo?: () => void }
export function Toast({ value, hide }: { value: ToastState | null; hide: () => void }) {
  // The last message stays in place while it fades out.
  const [shown, setShown] = useState<ToastState | null>(null)
  useEffect(() => {
    if (!value) return
    setShown(value)
    const t = setTimeout(hide, 6000)
    return () => clearTimeout(t)
  }, [value, hide])
  return (
    <div id="toast" role="status" className={value ? 'on' : ''}>
      {shown && <><span>{shown.text}</span>{shown.undo && <button tabIndex={value ? 0 : -1} onClick={() => { hide(); shown.undo!() }}>Undo</button>}</>}
    </div>
  )
}

export const CloseButton = ({ onClick }: { onClick: () => void }) => <button type="button" className="x" onClick={onClick} aria-label="Close"><Icon n="x" /></button>
