import { useEffect, useId, useRef } from 'react'
import { inr, parseAmount } from '../lib/format'
import { divide, ME, MOST, person, type How, type Person, type Split } from '../lib/split'
import { same, type Owed } from '../lib/types'
import { Seg } from './bits'
import { useView } from './context'
import { Icon } from './Icon'
import { DueField, monthLabel, newOwe } from './owe-fields'
import { useScripts } from './years'

/** The first version of the script that can keep several people for one expense. */
const SPLIT_SCRIPT = 14
export const newSplit = (canCollect: boolean): Split => ({ how: 'even', people: [person('', ME), person()], due: newOwe().due, save: canCollect ? 'all' : 'mine' })
/** What the Collect list has for an expense. Your part is whatever the others do not owe. */
export const splitOf = (lines: Owed[]): Split => ({ how: 'amount', people: [person('', ME), ...lines.map((c) => ({ ...person(c.tag, c.id), a: c.a.toFixed(2) }))], due: lines[0].due, save: 'all' })

const nameOf = (s: Split, i: number) => (i ? s.people[i].who.trim() || `Person ${i + 1}` : 'You')

/** What is wrong with the split, or nothing. */
export function splitError(s: Split, total: number): string | undefined {
  const d = divide(s, total), what = (n: number) => (s.how === 'percent' ? `${n}%` : inr(n))
  if (!(total > 0)) return 'Enter an amount to split.'
  if (d.bad) return 'Enter numbers only in the split.'
  if (d.left > 0) return `${what(d.left)} is not divided yet. Clear a box and that person takes the rest.`
  if (d.left < 0) return `The split is ${what(-d.left)} too much.`
  if (!s.people.some((p, i) => i && p.on && d.parts[i] > 0)) return 'Give at least one other person a part.'
  if (s.save === 'mine') return d.parts[0] > 0 ? undefined : 'Your own share is ₹0, so there is nothing to save.'
  const owing = s.people.filter((p, i) => i && p.on && d.parts[i] > 0), i = s.people.findIndex((p) => owing.includes(p) && !p.who.trim())
  if (i > 0) return `Enter a name for Person ${i + 1}, so you know who to collect from. Or save only your share.`
  if (owing.some((p) => same(p.who, 'Self'))) return 'Self is you. Enter the name of the other person.'
  const twice = owing.find((p, x) => owing.some((q, z) => z < x && same(p.who, q.who)))
  return twice && `${twice.who.trim()} is there twice. Give each person their own name.`
}

export function SplitFields({ value: s, whole, year, canCollect, onChange }: { value: Split; /** The expense's amount as typed. */ whole: string; year: number; canCollect: boolean; onChange: (s: Split) => void }) {
  const { book } = useView(), script = useScripts().data?.find((x) => x.year === year)?.version
  const typed = parseAmount(whole), total = typed > 0 ? typed : 0, d = divide(s, total), others = d.parts.slice(1).reduce((t, a) => t + Math.round(a * 100), 0) / 100
  const set = (id: string, to: Partial<Person>) => onChange({ ...s, people: s.people.map((p) => (p.id === id ? { ...p, ...to } : p)) })
  // Names already in use are suggested while typing. Any other name can be typed too.
  const known = useId(), free = book.tags.filter((t) => t !== 'Self' && !s.people.some((p) => same(p.who, t)))
  const rows = useRef<HTMLDivElement>(null), fresh = useRef(false)
  useEffect(() => { if (fresh.current) { fresh.current = false; rows.current?.querySelector<HTMLInputElement>('.part:last-child .who')?.focus() } }, [s.people.length])
  const add = () => { fresh.current = true; onChange({ ...s, people: [...s.people, person()] }) }
  // People without a name leave first.
  const fewer = () => { const blank = s.people.findLastIndex((p, x) => x > 0 && !p.who.trim()), i = blank > 0 ? blank : s.people.length - 1; onChange({ ...s, people: s.people.filter((_, x) => x !== i) }) }
  const box = (p: Person, key: 'a' | 'p', auto: number, name: string) => (
    <input className="field num" inputMode="decimal" autoComplete="off" disabled={!p.on} aria-label={`${name}, ${key === 'a' ? 'amount' : 'percent'}`} value={p.on ? (p[key] ?? auto.toFixed(2)) : '0'}
      onFocus={(e) => e.target.select()} onChange={(e) => set(p.id, { [key]: e.target.value })} onBlur={(e) => { if (!e.target.value.trim()) set(p.id, { [key]: undefined }) }} />
  )
  return (
    <div className="parted">
      <Seg<How> value={s.how} options={[['even', 'Equally'], ['amount', 'Amount'], ['share', 'Shares'], ['percent', 'Percent']]} onChange={(how) => onChange({ ...s, how })} />
      <div className="count"><span>Number of people</span><Steps value={s.people.length} min={2} max={MOST} what="people" less={fewer} more={() => onChange({ ...s, people: [...s.people, person()] })} /></div>
      <div role="group" aria-label="People" ref={rows}>{s.people.map((p, i) => {
        const name = nameOf(s, i)
        return (
          <div className={p.on ? 'li part' : 'li part out'} key={p.id}>
            <input type="checkbox" checked={p.on} onChange={(e) => set(p.id, { on: e.target.checked })} aria-label={`${name} takes part`} />
            <span>{i ? <input className="field who" name="who" list={known} autoComplete="off" autoCapitalize="words" spellCheck={false} maxLength={60} disabled={!p.on} placeholder={`Person ${i + 1}`} aria-label={`Name of person ${i + 1}`} value={p.who} onChange={(e) => set(p.id, { who: e.target.value })} /> : <b>You</b>}{(s.how === 'share' || s.how === 'percent') && <small className="num">{inr(d.parts[i])}</small>}</span>
            {s.how === 'even' ? <b className="num">{inr(d.parts[i])}</b>
              : s.how === 'share' ? <Steps value={p.on ? p.shares : 0} min={1} max={99} off={!p.on} what={`shares for ${name}`} less={() => set(p.id, { shares: p.shares - 1 })} more={() => set(p.id, { shares: p.shares + 1 })} />
                : s.how === 'amount' ? <span className="typed">₹{box(p, 'a', d.parts[i], name)}</span> : <span className="typed">{box(p, 'p', d.percents[i], name)}%</span>}
          </div>
        )
      })}</div>
      {total > 0 && d.left !== 0 && <p className="small warn" role="status">{d.left > 0 ? `${s.how === 'percent' ? `${d.left}%` : inr(d.left)} is not divided yet. Clear a box and that person takes the rest.` : `This is ${s.how === 'percent' ? `${-d.left}%` : inr(-d.left)} too much.`}</p>}
      <datalist id={known}>{free.map((t) => <option key={t} value={t} />)}</datalist>
      {s.people.length < MOST && <button type="button" className="btn" onClick={add}>Add a person</button>}
      {canCollect && <div role="radiogroup" aria-label="What to save">
        <label className="check"><input type="radio" name="split-save" checked={s.save === 'all'} onChange={() => onChange({ ...s, save: 'all' })} /><span>I paid for everyone<small className="muted">Saves {inr(total)} as your expense and puts {inr(others)} on your Collect list.</small></span></label>
        <label className="check"><input type="radio" name="split-save" checked={s.save === 'mine'} onChange={() => onChange({ ...s, save: 'mine' })} /><span>Save only my share<small className="muted">Saves {inr(d.parts[0])} as your expense. Nobody goes on your Collect list, so names are not needed.</small></span></label>
      </div>}
      {!canCollect && <p className="muted small">Saves only your share, {inr(d.parts[0])}, because Collect is hidden in Settings.</p>}
      {s.save === 'all' && <DueField value={s.due} onChange={(due) => onChange({ ...s, due })} />}
      {s.save === 'all' && old(script) && <p className="small warn">The script in your {year} sheet is older and cannot keep a split yet. Paste the latest Code.gs into it and publish a new version. Until then, save only your share.</p>}
    </div>
  )
}
/** Whether that version of the script is known to be too old for a split. */
export const old = (v: number | null | undefined) => typeof v === 'number' && v < SPLIT_SCRIPT

function Steps({ value, min, max, off, what, less, more }: { value: number; min: number; max: number; off?: boolean; what: string; less: () => void; more: () => void }) {
  return (
    <span className="steps"><button type="button" disabled={off || value <= min} onClick={less} aria-label={`Fewer ${what}`}><Icon n="minus" /></button><b className="num" aria-live="polite">{value}</b><button type="button" disabled={off || value >= max} onClick={more} aria-label={`More ${what}`}><Icon n="plus" /></button></span>
  )
}

/** For a split where someone has already paid. It can no longer be divided again. */
export const SplitPaid = ({ lines }: { lines: Owed[] }) => (
  <p className="muted small">Split with {lines.map((c) => `${c.tag} (${inr(c.a)}, ${c.got ? `paid back on ${Number(c.got.slice(8))} ${monthLabel(c.got)}` : 'not paid yet'})`).join(', ')}. Someone has paid, so change the rest on the Collect page.</p>
)
