import { QueryClientProvider, useIsMutating, type QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, HeadContent, Link, Outlet, retainSearchParams, ScriptOnce, Scripts, useNavigate, useRouter, useRouterState } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { daysIn, mon, today } from '../lib/format'
import type { Book } from '../lib/types'
import { FAKE } from '../source'
import css from '../styles/app.css?url'
import { LogoStyles } from '../ui/bank'
import { BillForm } from '../ui/bills'
import { Tip, Toast, type ToastState } from '../ui/bits'
import { useView, ViewContext, type View } from '../ui/context'
import { explain, session, useBook, useOwed, useSave } from '../ui/data'
import { BudgetForm, EntryForm, ItemForm, KeyForm } from '../ui/forms'
import { EmiForm } from '../ui/emi'
import { Head, SideButton } from '../ui/Head'
import { useIdle } from '../ui/idle'
import { Icon, type IconName } from '../ui/Icon'
import { useAutoBackup, useBackup } from '../ui/backup'
import { isDue, OweForm } from '../ui/owe'
import { readHidden, sectionOf, writeHidden, type Section } from '../ui/sections'
import { BodyBones, PageBones, TITLES, YEARLY } from '../ui/skeleton'
import { YearForm } from '../ui/years'
import { sheetMotion } from '../ui/sheet-motion'

const whole = (v: unknown, min: number, max: number) => (Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max ? Number(v) : undefined)

export const Route = createRootRouteWithContext<{ qc: QueryClient }>()({
  /** The chosen year, month and day live in the address, so Back and reload keep them. m=0 is the whole year, and no d is the whole month. */
  validateSearch: (s: Record<string, unknown>): { y?: number; m?: number; d?: number } => ({ y: whole(s.y, 2000, 2100), m: s.m === undefined ? undefined : whole(s.m, 0, 12), d: whole(s.d, 1, 31) }),
  search: { middlewares: [retainSearchParams(['y', 'm', 'd'])] },
  head: () => ({
    meta: [{ charSet: 'utf-8' }, { name: 'viewport', content: 'width=device-width,initial-scale=1,viewport-fit=cover' }, { name: 'robots', content: 'noindex' }, { title: 'Financial Tracker' },
      { name: 'description', content: 'Track income, spending and how each expense felt, day by day. Your records stay in your own Google Sheet.' }, { name: 'application-name', content: 'Financial Tracker' }, { name: 'apple-mobile-web-app-title', content: 'Tracker' },
      { name: 'color-scheme', content: 'light dark' }, { name: 'theme-color', content: '#f2f2f7' }, { name: 'format-detection', content: 'telephone=no' },
      { property: 'og:title', content: 'Financial Tracker' }, { property: 'og:description', content: 'Track income, spending and how each expense felt, day by day. Your records stay in your own Google Sheet.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }],
    links: [{ rel: 'stylesheet', href: css }, { rel: 'icon', type: 'image/svg+xml', href: '/icon.svg?v=7' }, { rel: 'apple-touch-icon', href: '/apple-touch-icon.png?v=7' }, { rel: 'manifest', href: '/site.webmanifest' }],
  }),
  shellComponent: Document,
  component: App,
  pendingComponent: Opening, pendingMs: 0, pendingMinMs: 0,
  notFoundComponent: () => <div className="wait"><div><h2>This page does not exist</h2><Link className="btn" to="/">Go to Dashboard</Link></div></div>,
})

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <ScriptOnce>{`document.documentElement.dataset.theme=localStorage.getItem('theme')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');if(localStorage.getItem('side')==='off')document.documentElement.dataset.side='off';document.documentElement.dataset.hidden=localStorage.getItem('hidden')||''`}</ScriptOnce>
        <HeadContent />
      </head>
      <body>{children}<Scripts /></body>
    </html>
  )
}

const NAV: [string, string, IconName][] = [['/', 'Dashboard', 'dash'], ['/expenses', 'Expenses', 'ex'], ['/income', 'Income', 'inc'], ['/forecast', 'Card forecast', 'next'], ['/recurring', 'Recurring', 'again'], ['/emi', 'EMI', 'emi'], ['/collect', 'Collect', 'col'], ['/emotions', 'Emotions', 'emo'], ['/tags', 'Tags', 'tag'], ['/settings', 'Settings', 'set']]
/** Phones have no room for these. Settings leads to them. */
const NO_PHONE = new Set(['/forecast', '/recurring', '/emi', '/collect'])

function App() {
  const { qc } = Route.useRouteContext()
  return <QueryClientProvider client={qc}><Shell /></QueryClientProvider>
}

/** What the server sends while the browser fetches the app itself, so the first thing on screen is the page's shape. */
function Opening() {
  const path = useRouterState({ select: (s) => s.location.pathname }), search = useRouterState({ select: (s) => s.location.search as { m?: number; id?: string } })
  return (
    <div className="app">
      <aside className="side"><p className="brand"><img src="/icon.svg?v=7" alt="" width="36" height="36" /><span>Financial Tracker</span></p><Nav path={path} due={0} /></aside>
      <main><div className="head"><h1>{TITLES[path] ?? 'Financial Tracker'}</h1>{YEARLY.has(path) && <span className="period sk" />}</div><BodyBones path={path} month={search.m !== 0} one={!!search.id} /></main>
    </div>
  )
}

const Nav = ({ path, due }: { path: string; due: number }) => (
  <nav aria-label="Main"><ul>{NAV.map(([to, label, icon]) => <li key={to} className={NO_PHONE.has(to) ? 'nophone' : undefined} data-section={sectionOf(to)?.id}><Link to={to} aria-current={path === to || (to === '/forecast' && path === '/statement') || (to === '/emi' && path === '/emi-pdf') ? 'page' : undefined}><Icon n={icon} /><span>{label}</span>{to === '/collect' && due > 0 && <em className="badge num" aria-label={`${due} to collect now`}>{due}</em>}</Link></li>)}</ul></nav>
)

function Shell() {
  const search = Route.useSearch(), navigate = useNavigate(), path = useRouterState({ select: (s) => s.location.pathname })
  const now = today(), y = search.y ?? now.y, m = search.m ?? (y === now.y ? now.m : 0), d = m && search.d && search.d <= daysIn(y, m) ? search.d : 0
  const { book, error, syncing, syncError, retry } = useBook(y)
  const due = useOwed().data?.filter(isDue).length ?? 0
  const saving = useIsMutating({ mutationKey: ['sheet'] }) > 0

  const idle = useIdle(saving), { running: backing, on: kept } = useBackup(), router = useRouter()

  const [message, setMessage] = useState<ToastState | null>(null)
  const hide = useCallback(() => setMessage(null), [])
  const toast = useCallback((text: string, undo?: () => void) => setMessage({ text, undo }), [])
  const save = useSave(toast)
  useAutoBackup(toast)

  const [theme, setTheme] = useState<'light' | 'dark'>(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'))
  const flip = () => {
    const next = theme === 'dark' ? 'light' : 'dark', set = () => { document.documentElement.dataset.theme = next; setTheme(next) }
    localStorage.setItem('theme', next)
    if (document.startViewTransition) document.startViewTransition(set)
    else set()
  }
  // The tab icon and the browser's own bar follow the chosen mode. /icon.svg follows the device until then.
  useEffect(() => {
    document.querySelector<HTMLLinkElement>('link[rel=icon]')?.setAttribute('href', `/icon-${theme}.svg?v=7`)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#000000' : '#f2f2f7')
  }, [theme, path])
  const [side, setSide] = useState(() => document.documentElement.dataset.side !== 'off')
  const toggleSide = () => {
    const set = () => {
      if (side) document.documentElement.dataset.side = 'off'
      else delete document.documentElement.dataset.side
      flushSync(() => setSide(!side))
      document.getElementById('sideb')?.focus({ preventScroll: true }) // the button moves, so keyboard focus goes with it
    }
    if (side) localStorage.setItem('side', 'off')
    else localStorage.removeItem('side')
    if (document.startViewTransition) document.startViewTransition(set)
    else set()
  }
  const [hidden, setAll] = useState<ReadonlySet<Section>>(readHidden), off = sectionOf(path), gone = !!off && hidden.has(off.id)
  const setHidden = (id: Section, on: boolean) => { const next = new Set(hidden); if (on) next.add(id); else next.delete(id); writeHidden(next); setAll(next) }
  // Until a mode is chosen here, follow the device when it switches.
  useEffect(() => {
    const device = matchMedia('(prefers-color-scheme:dark)')
    const follow = () => {
      if (localStorage.getItem('theme')) return
      const next = device.matches ? 'dark' : 'light'
      document.documentElement.dataset.theme = next
      setTheme(next)
    }
    device.addEventListener('change', follow)
    return () => device.removeEventListener('change', follow)
  }, [])
  // Makes the website installable. See public/sw.js. The installed app keeps its records with lib/local.ts.
  useEffect(() => { if (import.meta.env.PROD) navigator.serviceWorker?.register('/sw.js').catch(() => {}) }, [])
  // The installed app fetches the code of every page at once, so losing the connection while it is open does not stop you.
  useEffect(() => { if (kept) for (const r of Object.values(router.routesById)) void router.loadRouteChunk(r)?.catch(() => {}) }, [kept, router])
  const signOut = async () => {
    await fetch('/auth/signout', { method: 'POST' }).catch(() => {})
    location.assign('/login')
  }

  // One dialog for every form. The key gives each opening a fresh form.
  const dialog = useRef<HTMLDialogElement>(null), scrim = useRef<HTMLDivElement>(null), motion = useRef<ReturnType<typeof sheetMotion>>(null)
  const [form, setForm] = useState<{ key: number; body: (close: () => void) => ReactNode } | null>(null)
  useEffect(() => {
    motion.current = sheetMotion(dialog.current!, scrim.current!)
    return () => motion.current?.stop()
  }, [])
  useEffect(() => { if (form) motion.current?.open() }, [form])
  const close = () => motion.current?.close()
  const show = (body: (close: () => void) => ReactNode) => setForm((f) => ({ key: (f?.key ?? 0) + 1, body }))

  // Leaving while a change is still on its way to the sheet asks first.
  useEffect(() => {
    if (!saving) return
    const stay = (e: BeforeUnloadEvent) => { if (!session.ended) e.preventDefault() }
    addEventListener('beforeunload', stay)
    return () => removeEventListener('beforeunload', stay)
  }, [saving])

  const view: View = {
    book: book ?? { ...NOTHING, year: y }, loading: !book, y, m, d, toast, save, theme, flip, side, toggleSide, hidden, setHidden, signOut, idle,
    status: !book ? 'Loading' : saving ? 'Saving' : backing ? 'Backing up' : syncing ? 'Updating' : syncError ? 'Not up to date' : '',
    go: (to) => void navigate({ to: '.', search: { y: to.y ?? y, m: to.m ?? (to.y ? 0 : m), d: to.d || undefined }, resetScroll: false }),
    add: (k) => show((c) => <EntryForm kind={k} close={c} />),
    edit: (e) => show((c) => <EntryForm kind={e.k} entry={e} close={c} />),
    budget: () => show((c) => <BudgetForm close={c} />),
    item: (kind, name) => show((c) => <ItemForm kind={kind} name={name} close={c} />),
    open: show,
    key: (id) => show((c) => <KeyForm id={id} close={c} />),
  }

  const kind = path === '/income' ? 'inc' : 'ex'
  return (
    <ViewContext.Provider value={view}>
      <div className="app">
        <aside className="side">
          <p className="brand"><img src={`/icon-${theme}.svg?v=7`} alt="" width="36" height="36" /><span>Financial Tracker</span>{side && <SideButton shown onClick={toggleSide} />}</p>
          <Nav path={path} due={due} />
          <div className="foot">
            <button onClick={flip}><Icon n="theme" />{theme === 'dark' ? 'Light' : 'Dark'} mode</button>
            <button onClick={signOut}><Icon n="out" />Sign out</button>
            <p className="ver num">Version {__APP_VERSION__}{FAKE && <i className="fakedot" title="Fake data is shown" />}</p>
          </div>
        </aside>
        <main>{!book && error && !side && <SideButton shown={false} onClick={toggleSide} />}{gone ? <Hidden id={off.id} label={off.label} /> : book ? (book.missing && RECORDS.has(path) ? <NoSheet title={NAV.find(([to]) => to === path)?.[1] ?? 'Card'} card={path === '/card'} /> : <Outlet />) : error ? <Failed error={error} retry={retry} /> : <PageBones path={path} month={m > 0} card={(search as { card?: string }).card} one={!!(search as { id?: string }).id} />}</main>
        {book && !gone && path === '/collect' && <button className="btn primary fab" onClick={() => show((c) => <OweForm close={c} />)} aria-label="Add money to collect"><Icon n="plus" /></button>}
        {book && !gone && path === '/recurring' && <button className="btn primary fab" onClick={() => show((c) => <BillForm close={c} />)} aria-label="Add a recurring payment"><Icon n="plus" /></button>}
        {book && !gone && path === '/emi' && <button className="btn primary fab" onClick={() => show((c) => <EmiForm close={c} />)} aria-label="Add an EMI"><Icon n="plus" /></button>}
        {book && !book.missing && !gone && path !== '/emi' && path !== '/emi-pdf' && path !== '/collect' && path !== '/recurring' && path !== '/statement' && path !== '/settings' && path !== '/activity' && path !== '/card' && <button className="btn primary fab" onClick={() => view.add(kind)} aria-label={`Add ${kind === 'inc' ? 'income' : 'expense'}`}><Icon n="plus" /></button>}
      </div>
      {book && <LogoStyles logos={book.logos} />}
      <div id="scrim" ref={scrim} />
      <dialog id="dlg" ref={dialog} aria-labelledby="dt">{form && book && <div key={form.key}>{form.body(close)}</div>}</dialog>
      <Tip /><Toast value={message} hide={hide} />
    </ViewContext.Provider>
  )
}

/** For an old link or bookmark to a section that is turned off. */
function Hidden({ id, label }: { id: Section; label: string }) {
  const { setHidden } = useView()
  return <><Head title={label} period={false} /><section className="panel"><div className="empty"><h2>{label} is hidden</h2><p className="muted">You turned it off in Settings. What you saved in it is still there.</p><button className="btn primary" onClick={() => setHidden(id, false)}>Show {label}</button></div></section></>
}

/** Stands in for a year until it is read. */
const NOTHING: Book = { year: 0, years: [], budgets: [], entries: [], logos: [], cards: [], tags: [] }
/** Pages that show a year's entries. */
const RECORDS = new Set(['/', '/expenses', '/income', '/emotions', '/tags', '/card'])
function NoSheet({ title, card }: { title: string; card: boolean }) {
  const { book, y, m, d, go, open } = useView(), near = book.years.length ? book.years.reduce((a, b) => (Math.abs(b - y) < Math.abs(a - y) ? b : a)) : 0
  return (
    <>
      <Head title={title} period={card ? 'year' : true} />
      <section className="panel"><div className="empty">
        <h2>Nothing is recorded for {!card && d ? d + ' ' : ''}{!card && m ? mon(m) + ' ' : ''}{y}</h2>
        <p className="muted">There is no sheet for {y}.{near ? ` You have records for ${book.years.join(', ')}.` : ''}</p>
        <div className="act">{near > 0 && <button className="btn" onClick={() => go({ y: near, m, d: m && d <= daysIn(near, m) ? d : 0 })}>Go to {near}</button>}<button className="btn" onClick={() => open((c) => <YearForm year={y} close={c} />)}>Link a sheet for {y}</button></div>
      </div></section>
    </>
  )
}

const Failed = ({ error, retry }: { error: Error; retry: () => void }) => <div className="wait" role="status"><div><h2>Your entries could not be loaded</h2><p>{explain(error)}</p><button className="btn" onClick={retry}>Try again</button></div></div>
