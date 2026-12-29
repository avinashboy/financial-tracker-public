import { useCallback, useEffect, useRef, useState } from 'react'
import { beat, goodIdle, MAX_IDLE, MIN_IDLE } from '../lib/idle'
import { session } from './data'
import { useView } from './context'

/** When something was last done, in any tab of this browser. */
const SEEN = 'seen'
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove', 'scroll'] as const

async function tell(minutes?: number): Promise<number> {
  const r = await fetch('/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ minutes }) })
  if (r.status === 401) leave()
  if (!r.ok) throw new Error('failed')
  return ((await r.json()) as { minutes: number }).minutes
}
function leave() {
  session.ended = true
  location.replace('/login#idle')
}

/** Signs out after the chosen minutes without activity. It waits up to a minute for changes still on their way to the sheet. */
export function useIdle(saving: boolean) {
  const [minutes, setMinutes] = useState<number | null>(null), busy = useRef(saving)
  useEffect(() => { busy.current = saving }, [saving])
  useEffect(() => {
    let told = 0, out = false, limit: number | null = null
    const seen = () => Number(localStorage.getItem(SEEN)) || Date.now()
    const ping = () => { told = Date.now(); tell().then((n) => { limit = n; setMinutes(n) }, () => {}) }
    const over = () => {
      if (out) return true
      const late = limit === null ? -1 : Date.now() - seen() - limit * 60_000
      if (late < 0 || (busy.current && late < 60_000)) return false
      out = true
      void fetch('/auth/signout', { method: 'POST' }).catch(() => {}).then(leave)
      return true
    }
    // Checked first, so moving the mouse after the time is up does not start it again.
    const act = () => {
      const now = Date.now()
      if (now - seen() < 1000) return
      if (over()) return
      localStorage.setItem(SEEN, String(now))
      if (now - told > beat(limit ?? 1)) ping()
    }
    // Settings changed the time. Other tabs and devices hear of it the next time they tell of activity.
    const changed = (e: Event) => { limit = (e as CustomEvent<number>).detail; setMinutes(limit) }
    localStorage.setItem(SEEN, String(Date.now()))
    ping()
    const timer = setInterval(over, 1000)
    EVENTS.forEach((n) => addEventListener(n, act, { passive: true, capture: true }))
    addEventListener('visibilitychange', over)
    addEventListener('pageshow', over)
    addEventListener('idle-limit', changed)
    return () => {
      clearInterval(timer)
      EVENTS.forEach((n) => removeEventListener(n, act, { capture: true }))
      removeEventListener('visibilitychange', over)
      removeEventListener('pageshow', over)
      removeEventListener('idle-limit', changed)
    }
  }, [])
  const change = useCallback(async (n: number) => { dispatchEvent(new CustomEvent('idle-limit', { detail: await tell(n) })) }, [])
  return { minutes, change }
}

const CHOICES = [[15, '15 minutes'], [30, '30 minutes'], [60, '1 hour']] as const
export const lasts = (n: number) => (n % 60 === 0 ? `${n / 60} hour${n === 60 ? '' : 's'}` : `${n} minute${n === 1 ? '' : 's'}`)

export function IdleSetting() {
  const { idle: { minutes, change }, toast } = useView()
  const [custom, setCustom] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const own = minutes !== null && !CHOICES.some(([n]) => n === minutes), open = custom || own
  const save = async (n: number) => {
    setBusy(true)
    setError('')
    try {
      await change(n)
      setCustom(false)
      toast(`You will be signed out after ${lasts(n)} without activity`)
    } catch {
      setError('That was not saved. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <label className="li"><span style={{ flex: 1, margin: 0, fontSize: '1rem', color: 'var(--ink)' }}><b>Sign out after</b></span>
        <select className="field" disabled={minutes === null || busy} value={open ? 'own' : (minutes ?? '')} onChange={(e) => (e.target.value === 'own' ? setCustom(true) : void save(Number(e.target.value)))}>
          {minutes === null && <option value="">Loading</option>}{CHOICES.map(([n, label]) => <option key={n} value={n}>{label}</option>)}<option value="own">Custom</option>
        </select></label>
      {open && (
        <form className="li" noValidate key={minutes} onSubmit={(e) => { e.preventDefault(); const n = Number(new FormData(e.currentTarget).get('n')); if (goodIdle(n)) void save(n); else setError(`Enter whole minutes, from ${MIN_IDLE} to ${MAX_IDLE} (24 hours).`) }}>
          <input className="field" name="n" type="number" inputMode="numeric" min={MIN_IDLE} max={MAX_IDLE} step={1} defaultValue={minutes ?? ''} aria-label="Minutes without activity" aria-describedby="idle-error" autoComplete="off" /><span className="muted">minutes</span><button className="btn primary" disabled={busy}>Save</button>
        </form>
      )}
      {error && <p id="idle-error" role="alert" className="li small warn">{error}</p>}
    </>
  )
}
