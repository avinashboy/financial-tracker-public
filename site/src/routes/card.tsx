import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { Bank } from '../ui/bank'
import { useView } from '../ui/context'
import { EntryTable } from '../ui/EntryTable'
import { ItemForm } from '../ui/forms'
import { Head } from '../ui/Head'

/** One card's entries for the whole year. */
export const Route = createFileRoute('/card')({
  validateSearch: (s: Record<string, unknown>): { card: string } => ({ card: String(s.card ?? '').slice(0, 60) }),
  component: Page,
  head: () => ({ meta: [{ title: 'Card | Financial Tracker' }] }),
})

function Page() {
  const { card } = Route.useSearch(), { book, y, open } = useView(), navigate = useNavigate()
  const own = book.cards.find((c) => c.name === card), type = own?.type ?? book.entries.find((e) => e.card === card)?.type
  // The address follows a new name, and a removed card leads back to the list.
  const moved = (name?: string) => void (name ? navigate({ to: '/card', search: { card: name }, replace: true }) : navigate({ to: '/settings' }))
  return (
    <>
      <Head title={card || 'Card'} period="year" mark={<Bank card={card} type={type} />}
        action={own && <button className="btn" onClick={() => open((c) => <ItemForm kind="card" name={card} close={c} moved={moved} />)}>Edit card</button>} />
      <p className="muted back"><Link className="link" to="/settings">Back to Settings</Link></p>
      <EntryTable key={`${y}-${card}`} k="ex" card={card} />
    </>
  )
}
