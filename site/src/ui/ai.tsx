import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { dropAiKey, getAiKey, putAiKey } from '../source'
import { useView } from './context'
import { explain } from './data'
import { Form, useFocus } from './forms'

/** When the OpenRouter key was saved, or null. The key itself never comes to the browser. */
export const useAiKey = () => useQuery({ queryKey: ['aikey'], queryFn: () => getAiKey() })

/** then runs after saving, for a page that was waiting for the key. */
export function AiKeyForm({ close, then }: { close: () => void; then?: () => void }) {
  const qc = useQueryClient(), { toast } = useView(), saved = useAiKey().data?.saved, focus = useFocus()
  const [v, setV] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [sure, setSure] = useState(false)
  const run = async (work: () => Promise<unknown>, done: string, after?: () => void) => {
    setBusy(true)
    setError('')
    try {
      await work()
      await qc.invalidateQueries({ queryKey: ['aikey'] })
      toast(done)
      if (after) after()
      else close()
    } catch (err) {
      setError(explain(err))
    } finally {
      setBusy(false)
    }
  }
  const save = () => (/^sk-or-[\w-]{20,200}$/.test(v.trim()) ? void run(() => putAiKey({ data: { key: v.trim() } }), 'OpenRouter key saved', then) : setError('An OpenRouter key starts with sk-or-. Copy the whole key.'))
  const remove = () => (sure ? void run(() => dropAiKey(), 'OpenRouter key removed') : setSure(true))
  return (
    <Form title={saved ? 'Replace the OpenRouter key' : 'Add your OpenRouter key'} onSubmit={save} close={close} error={error}
      buttons={<>{!!saved && <button type="button" className="btn danger" disabled={busy} onClick={remove}>{sure ? 'Remove for good' : 'Remove'}</button>}<button className="btn primary" disabled={busy}>{busy ? 'Checking' : 'Save key'}</button></>}>
      <label><span>{saved ? 'New key' : 'Key'}</span><input ref={focus} className="field" type="password" name="aikey" autoComplete="off" spellCheck={false} placeholder="sk-or-" maxLength={220} value={v} onChange={(e) => { setV(e.target.value); setError('') }} /></label>
      <p className="muted small">It is checked with OpenRouter, then encrypted and saved. It is opened only on the server, when you select Read with AI, and is never shown again.</p>
      <p className="muted small">Make a key on <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noreferrer">openrouter.ai</a>, and give it a small credit limit.</p>
    </Form>
  )
}
