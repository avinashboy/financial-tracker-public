import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { addToken, dropToken, getTokens } from '../source'
import { date } from '../lib/format'
import type { Token } from '../lib/types'
import { Seg } from './bits'
import { useView } from './context'
import { explain } from './data'
import { Form, useFocus } from './forms'

export const useTokens = () => useQuery({ queryKey: ['tokens'], queryFn: () => getTokens() })
export const tokenNote = (t: Token) => `${t.access === 'write' ? 'Can read and change' : 'Can only read'}. ${t.used ? `Last used by ${t.agent}, ${date(t.used)}` : 'Not used yet'}.`

type App = 'code' | 'desktop' | 'cursor'
const APPS: [App, string][] = [['code', 'Claude Code'], ['desktop', 'Claude Desktop'], ['cursor', 'Cursor']]
const WHERE: Record<App, string> = {
  code: 'Run this in a terminal.',
  desktop: 'In Claude Desktop, open Settings > Developer > Edit Config, add this, then restart the app. It needs Node.js.',
  cursor: 'Add this to the file .cursor/mcp.json in your user folder. Most other agents use the same format.',
}
function setup(app: App, token: string) {
  const url = location.origin + '/mcp', json = (v: unknown) => JSON.stringify({ mcpServers: { 'financial-tracker': v } }, null, 2)
  if (app === 'code') return `claude mcp add --transport http --scope user financial-tracker ${url} --header "Authorization: Bearer ${token}"`
  if (app === 'cursor') return json({ url, headers: { Authorization: 'Bearer ' + token } })
  // The header has no space here because some apps on Windows split it.
  return json({ command: 'npx', args: ['-y', 'mcp-remote@0.19.0', url, '--no-oauth', '--header', 'Authorization:${AUTH}'], env: { AUTH: 'Bearer ' + token } })
}

/** Makes a token, then shows it once with the set-up text for each agent. */
export function NewTokenForm({ close }: { close: () => void }) {
  const qc = useQueryClient(), { toast } = useView(), focus = useFocus()
  const [name, setName] = useState(''), [access, setAccess] = useState<'write' | 'read'>('write')
  const [token, setToken] = useState(''), [app, setApp] = useState<App>('code'), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const create = async () => {
    if (!name.trim()) return setError('Enter a name.')
    setBusy(true)
    try {
      setToken(await addToken({ data: { name: name.trim(), access } }))
      setError('')
      await qc.invalidateQueries({ queryKey: ['tokens'] })
    } catch (err) {
      setError(explain(err))
    } finally {
      setBusy(false)
    }
  }
  const copy = () => navigator.clipboard.writeText(setup(app, token)).then(() => toast('Copied'), () => setError('Copying was blocked. Select the text instead.'))
  if (token) {
    return (
      <Form title="Connect your agent" onSubmit={copy} close={close} error={error} buttons={<><button type="button" className="btn" onClick={close}>Done</button><button className="btn primary">Copy</button></>}>
        <p><b>This is shown only once.</b> <span className="muted">Anyone who has it can {access === 'write' ? 'read and change' : 'read'} your entries until you remove it.</span></p>
        <Seg value={app} options={APPS} onChange={setApp} />
        <p className="muted small">{WHERE[app]}</p>
        <pre className="code" tabIndex={0}>{setup(app, token)}</pre>
      </Form>
    )
  }
  return (
    <Form title="Connect an agent" onSubmit={() => void create()} close={close} error={error} buttons={<button className="btn primary" disabled={busy}>Create token</button>}>
      <label><span>Name</span><input ref={focus} className="field" maxLength={40} autoComplete="off" placeholder="Claude Code on my laptop" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div><p className="lab">What it can do</p><Seg value={access} options={[['write', 'Read and change'], ['read', 'Only read']]} onChange={setAccess} /></div>
      <p className="muted small">Make one for each agent, so your history shows which one made a change and you can remove one without the others.</p>
    </Form>
  )
}

export function TokenForm({ token, close }: { token: Token; close: () => void }) {
  const qc = useQueryClient(), { toast } = useView(), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const remove = async () => {
    setBusy(true)
    try {
      await dropToken({ data: { id: token.id } })
      close()
      toast(`Removed ${token.name}`)
      await qc.invalidateQueries({ queryKey: ['tokens'] })
    } catch (err) {
      setError(explain(err))
      setBusy(false)
    }
  }
  return (
    <Form title={token.name} onSubmit={() => void remove()} close={close} error={error} buttons={<button className="btn danger" disabled={busy}>Remove token</button>}>
      <p className="muted">{tokenNote(token)} Created {date(token.created)}.</p>
      <p className="muted small">Removing it stops the agent at once. What it did stays in your history.</p>
    </Form>
  )
}
