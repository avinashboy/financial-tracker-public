import { createFileRoute } from '@tanstack/react-router'
import { useView } from '../ui/context'
import { EntryTable } from '../ui/EntryTable'
import { Head } from '../ui/Head'
import { Refresh } from '../ui/Refresh'

export const Route = createFileRoute('/expenses')({ component: Page, head: () => ({ meta: [{ title: 'Expenses | Financial Tracker' }] }) })

function Page() {
  const { y, m, d } = useView()
  return <><Head title="Expenses" add="ex" action={<Refresh />} /><EntryTable key={`${y}-${m}-${d}`} k="ex" /></>
}
