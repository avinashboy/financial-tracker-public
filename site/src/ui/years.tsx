import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { dropYear, getScripts, getYears, putYear } from '../source'
import { today } from '../lib/format'
import { useView } from './context'
import { explain } from './data'
import { Form, useFocus } from './forms'
import { FormBones } from './skeleton'

export const useYears = () => useQuery({ queryKey: ['years'], queryFn: () => getYears() })

/** The version of the script in each year's sheet. Read again with the links, and when you come back from updating one. */
export const useScripts = () => useQuery({ queryKey: ['years', 'scripts'], queryFn: () => getScripts(), staleTime: 0, refetchOnWindowFocus: 'always' })
export const LATEST = __SCRIPT_VERSION__
/** Script version 11, latest */
export const versionLabel = (v: number | null | undefined) => (v === undefined ? '' : v === null ? 'script did not answer' : v >= LATEST ? `script version ${v}, the latest` : v ? `script version ${v}, the latest is ${LATEST}` : `older script, the latest is version ${LATEST}`)

/** Links a year to the Apps Script inside its Google Sheet, or changes the link. */
export function YearForm({ year, close }: { year?: number; close: () => void }) {
  const years = useYears()
  return years.data ? <Fields links={years.data} year={year} close={close} />
    : <Form title="Link a year" onSubmit={() => void years.refetch()} close={close} error={years.error ? explain(years.error) : ''} buttons={<button className="btn" disabled={!years.error}>Try again</button>}><FormBones /></Form>
}

function Fields({ links, year, close }: { links: NonNullable<ReturnType<typeof useYears>['data']>; year?: number; close: () => void }) {
  const qc = useQueryClient(), { toast } = useView(), old = links.find((l) => l.year === year), last = links.at(-1)
  const focus = useFocus(!old)
  const [when, setWhen] = useState(String(year ?? (last ? last.year + 1 : today().y))), [script, setScript] = useState(old?.script ?? ''), [secret, setSecret] = useState('')
  const [busy, setBusy] = useState<'' | 'save' | 'remove'>(''), [error, setError] = useState('')
  const run = async (what: 'save' | 'remove', work: () => Promise<unknown>, done: string) => {
    setBusy(what)
    setError('')
    try {
      await work()
      close()
      toast(done)
      await Promise.all([qc.invalidateQueries({ queryKey: ['years'] }), qc.invalidateQueries({ queryKey: ['book'] })])
    } catch (err) {
      setError(explain(err))
      setBusy('')
    }
  }
  const save = () => {
    const y = Number(when)
    if (!Number.isInteger(y) || y < 2000 || y > 2100) return setError('Enter a year, such as 2027.')
    if (!old && links.some((l) => l.year === y)) return setError(`${y} already has a sheet. Select it in Settings to change its link.`)
    if (!script.trim()) return setError('Paste the Apps Script link.')
    const key = secret.trim()
    if (key && !/^[\x21-\x7e]{32,200}$/.test(key)) return setError('That is not the whole API secret. Copy the value of API_SECRET again.')
    void run('save', () => putYear({ data: { year: y, script: script.trim(), secret: key || undefined } }), `${y} is linked`)
  }
  return (
    <Form title={old ? `${old.year} sheet` : 'Link a year'} onSubmit={save} close={close} error={error} buttons={<>
      {old && <button type="button" className="btn danger" disabled={!!busy} onClick={() => void run('remove', () => dropYear({ data: { year: old.year } }), `Removed the ${old.year} link`)}>Remove link</button>}
      <button className="btn primary" disabled={!!busy}>{busy === 'save' ? 'Linking' : old ? 'Save' : 'Link year'}</button></>}>
      {!old && <label><span>Year</span><input className="field" inputMode="numeric" maxLength={4} autoComplete="off" value={when} onChange={(e) => setWhen(e.target.value)} /></label>}
      <label><span>Apps Script link</span><input ref={focus} className="field" type="url" autoComplete="off" spellCheck={false} maxLength={500} placeholder="https://script.google.com/macros/s/…/exec" value={script} onChange={(e) => setScript(e.target.value)} /></label>
      <label><span>{old ? 'New API secret' : 'API secret'}</span><input className="field" type="password" name="sheetsecret" autoComplete="off" spellCheck={false} maxLength={220} placeholder={old ? 'Leave empty to keep the saved one' : 'The value of API_SECRET'} value={secret} onChange={(e) => { setSecret(e.target.value); setError('') }} /></label>
      {!busy && <p className="muted small">The secret is in the Apps Script, under Project Settings &gt; Script properties. It is saved encrypted and never shown again.</p>}
      <p className="muted small">{busy === 'save' ? 'Connecting. A blank sheet gets its tabs now, which can take a minute.' : old ? 'Removing the link keeps the Google Sheet and everything in it.' : 'In that year\'s Google Sheet, choose Extensions > Apps Script. The sheet can be blank: its tabs, headings, cards and tags are added for you.'}</p>
    </Form>
  )
}
