import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useView } from './context'
import { explain, readAgain } from './data'
import { Icon } from './Icon'

/** Reads everything on screen from the Google Sheet again, for rows that were just typed there. */
export function Refresh() {
  const qc = useQueryClient(), { status, toast } = useView(), [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      await readAgain(qc)
      toast('Up to date')
    } catch (err) {
      toast(explain(err))
    } finally {
      setBusy(false)
    }
  }
  // While a change is on its way to the sheet, a new reading could miss it.
  return <button className={'again' + (busy ? ' on' : '')} onClick={() => void run()} disabled={busy || status === 'Saving'} aria-label="Refresh from the Google Sheet" title="Refresh from the Google Sheet"><Icon n="sync" /></button>
}
