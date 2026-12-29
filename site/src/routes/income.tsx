import { createFileRoute } from '@tanstack/react-router'
import { useView } from '../ui/context'
import { EntryTable } from '../ui/EntryTable'
import { Head } from '../ui/Head'
import { Refresh } from '../ui/Refresh'

export const Route = createFileRoute('/income')({ component: Page, head: () => ({ meta: [{ title: 'Income | Financial Tracker' }] }) })

function Page() {
  const { y, m, d } = useView()
  return <><Head title="Income" add="inc" action={<Refresh />} /><EntryTable key={`${y}-${m}-${d}`} k="inc" /></>
}
