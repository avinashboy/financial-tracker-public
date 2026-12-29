import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { today } from '../lib/format'
import { same, type Book, type Kind } from '../lib/types'
import { useView } from './context'
import { jobs } from './data'

const FAVOURITES = 5
/** The tags used most, where a recent use counts for more: each one is worth half as much after 30 days. */
export function favourites(b: Book, tags: string[], k?: Kind) {
  const now = today(), end = Date.UTC(now.y, now.m - 1, now.d), score = new Map<string, number>()
  for (const e of b.entries) {
    if (k && e.k !== k) continue
    const days = Math.max(0, (end - Date.UTC(b.year, e.m - 1, e.d)) / 864e5)
    score.set(e.tag, (score.get(e.tag) ?? 0) + 0.5 ** (days / 30))
  }
  return tags.filter((t) => score.has(t)).sort((x, y) => score.get(y)! - score.get(x)!).slice(0, FAVOURITES)
}

/** Chooses a tag by typing part of it. Opens with the favourites first, and can add a tag that is not there yet. */
export function TagPicker({ label, value, tags, kind, onChange }: { label: string; value: string; tags: string[]; kind?: Kind; onChange: (tag: string) => void }) {
  const { book, save } = useView(), id = useId(), box = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [at, setAt] = useState(0)
  const said = q.trim(), low = said.toLowerCase()
  const top = said ? [] : favourites(book, tags, kind)
  // Tags that start with what was typed come before those that only contain it.
  const rest = said ? tags.filter((t) => t.toLowerCase().includes(low)).sort((a, b) => Number(b.toLowerCase().startsWith(low)) - Number(a.toLowerCase().startsWith(low)))
    : tags.filter((t) => !top.includes(t)).sort((a, b) => a.localeCompare(b))
  const fresh = said && said.length <= 60 && !tags.some((t) => same(t, said)) ? said : ''
  const all = [...top, ...rest, ...(fresh ? [fresh] : [])]

  const show = () => { setQ(''); setAt(0); setOpen(true) }
  const choose = (t: string) => {
    if (t === fresh) save(jobs.list({ op: 'save', kind: 'tag', name: t }))
    onChange(t)
    setQ('')
    setOpen(false)
  }
  useEffect(() => { if (open) list.current?.scrollIntoView({ block: 'nearest' }) }, [open])
  useEffect(() => { if (open) list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }) }, [open, at])
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return show()
      if (all.length) setAt((at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length)
    } else if (e.key === 'Enter' && open) { e.preventDefault(); if (all[at]) choose(all[at]) }
    else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setQ(''); setOpen(false) }
  }
  const option = (t: string, i: number) => (
    <div key={t} id={`${id}-${i}`} role="option" aria-selected={i === at} className={t === value ? 'on' : undefined} onPointerMove={() => setAt(i)} onClick={() => choose(t)}>{t === fresh ? `Add "${t}" as a new tag` : t}</div>
  )
  return (
    <div className="pick" ref={box} onBlur={(e) => { if (!box.current?.contains(e.relatedTarget)) { setQ(''); setOpen(false) } }}>
      <label className="lab" htmlFor={id}>{label}</label>
      <input id={id} className="field" name="tag" role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={open && all.length ? `${id}-${at}` : undefined}
        autoComplete="off" spellCheck={false} maxLength={60} value={open ? q : value} placeholder={open ? 'Type to search' : 'Choose tag'}
        onClick={() => { if (!open) show() }} onChange={(e) => { setQ(e.target.value); setAt(0); setOpen(true) }} onKeyDown={key} />
      {open && (
        // Pressing the list must not take focus from the box, which would close it.
        <div className="opts" ref={list} id={`${id}-list`} role="listbox" aria-label={label} onMouseDown={(e) => e.preventDefault()}>
          {top.length > 0 && <p aria-hidden="true">Used most</p>}{top.map(option)}
          {top.length > 0 && rest.length > 0 && <p aria-hidden="true">All tags</p>}{rest.map((t, i) => option(t, top.length + i))}
          {fresh && option(fresh, all.length - 1)}
        </div>
      )}
    </div>
  )
}
