import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { date, inr } from '../lib/format'
import type { Entry } from '../lib/types'
import type { Made } from '../lib/jobs'
import { again, auto, backUp, discard, NONE, now, onFresh, ready, setEvery, watch, type Every, type Refused } from '../lib/local'
import { LOCAL } from '../source'
import { useView } from './context'
import { explain, showAgain } from './data'
import { RowBones } from './skeleton'

/** Where the installed app's backup stands. In a browser it is always off. */
export const useBackup = () => useSyncExternalStore(watch, now, () => NONE)

/** Backs up when it is due, shows what came in from the sheets, and tells of a change that a sheet refused. */
export function useAutoBackup(toast: (m: string) => void) {
  const qc = useQueryClient(), { on, refused } = useBackup(), before = useRef<number | null>(null)
  useEffect(() => { if (LOCAL) return onFresh(() => void showAgain(qc).catch(() => {})) }, [qc])
  useEffect(() => { if (LOCAL && on) void auto() }, [on])
  useEffect(() => {
    if (!on) return
    if (refused.length > (before.current ?? 0)) toast(`${refused.length === 1 ? 'A change was' : `${refused.length} changes were`} not accepted by the sheet. See Backup in Settings.`)
    before.current = refused.length
  }, [on, refused.length, toast])
}

const changes = (n: number) => `${n} change${n === 1 ? '' : 's'}`
const when = (ms: number) => new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export function BackupSetting() {
  const b = useBackup(), { toast } = useView(), [error, setError] = useState(''), [begun, setBegun] = useState(false)
  useEffect(() => { ready().then(() => setBegun(true), (err) => setError(explain(err))) }, [])
  const run = async (work: () => Promise<void>, done?: string) => {
    setError('')
    try { await work(); if (done) toast(done) } catch (err) { setError(explain(err)) }
  }
  if (!b.on) return error ? <p role="alert" className="li small warn">{error}</p> : begun ? <p className="li muted">{b.why}</p> : <RowBones n={2} />
  const problem = error || (b.problem && explain(new Error(b.problem)))
  return (
    <>
      <label className="li"><span style={{ flex: 1, margin: 0, fontSize: '1rem', color: 'var(--ink)' }}><b>Back up</b></span>
        <select className="field" value={b.every} onChange={(e) => void run(() => setEvery(e.target.value as Every))}><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option></select></label>
      <div className="li fakerow"><span role="status"><b>{b.waiting ? `${changes(b.waiting)} not in the sheet yet` : b.refused.length ? `${changes(b.refused.length)} not accepted, the rest is in the sheet` : 'Everything is in the sheet'}</b><small className="muted">Last backup {when(b.last)}</small></span>
        <button className="btn primary" disabled={b.running} onClick={() => void run(async () => { await backUp(); toast(now().refused.length ? 'Backed up, except the changes listed in Settings' : 'Backed up to the Google Sheet') })}>{b.running ? 'Backing up' : 'Back up now'}</button></div>
      {problem && !b.running && <p role="alert" className="li small warn">{problem}{b.waiting > 0 && ' Your changes are still on this device.'}</p>}
      {b.refused.map((r) => (
        <div className="li refused" key={r.id}><span><b>{what(r.made)}</b><small className="warn">{why(r)}</small></span>
          <button className="btn" disabled={b.running} onClick={() => void run(async () => { await again(r); await backUp() })}>{r.error === 'changed' && (r.made[0] === 'save' || r.made[0] === 'remove') ? 'Use mine' : 'Try again'}</button>
          <button className="btn danger" disabled={b.running} onClick={() => void run(() => discard(r.id), 'Change discarded')}>Discard</button></div>
      ))}
    </>
  )
}

const why = (r: Refused) => (r.error === 'changed' ? 'It was changed or deleted in the sheet meanwhile, so yours was not saved.' : `Not saved. ${explain(new Error(r.error))}`)
/** A refused change in a few words. */
function what([name, args]: Made): string {
  const [a, b, c] = args as any[], entry = (e: Entry, year: number) => `${e.n || 'No name'}, ${inr(e.a)}, ${date(new Date(year, e.m - 1, e.d).getTime())}`
  if (name === 'save') return `${c ? 'Changed' : 'Added'} ${entry(b, a)}`
  if (name === 'remove') return `Deleted ${entry(b, a)}`
  if (name === 'restore') return `Restored ${entry(b, a)}`
  if (name === 'receive') return `${a.tag} paid back ${inr(a.a)}`
  if (name === 'unreceive') return `${a.tag} did not pay back ${inr(a.a)}`
  if (name === 'owe') return `${b.tag} owes ${inr(b.a)}`
  if (name === 'dropOwed') return `${a.tag} no longer owes ${inr(a.a)}`
  if (name === 'bill') return `Saved ${a.n}, ${inr(a.a)}`
  if (name === 'dropBill') return `Removed ${a.n}`
  if (name === 'statement' || name === 'dropStatement') return `${name === 'statement' ? 'Saved' : 'Removed'} the ${a.card} statement`
  if (name === 'budget') return `Budget of ${inr(c)} in ${a}`
  if (name === 'list') return `${a.op === 'remove' ? 'Removed' : a.old ? 'Changed' : 'Added'} ${a.kind} ${a.name}`
  return `Logo of ${a.name}`
}
