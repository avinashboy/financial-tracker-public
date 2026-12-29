import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent, type ReactNode } from 'react'
import { count, date, inr, today } from '../lib/format'
import { same, sheetUrl, TYPES, type ListKind } from '../lib/types'
import { CREDIT, hasDates } from '../lib/cards'
import { isSalary } from '../lib/bills'
import { isEmi } from '../lib/emi'
import { logoFor } from '../lib/logos'
import { FAKE, LOCAL, setFake } from '../source'
import { Bank, LogoForm, logoNote } from '../ui/bank'
import { Options } from '../ui/bits'
import { AiKeyForm, useAiKey } from '../ui/ai'
import { NewTokenForm, TokenForm, tokenNote, useTokens } from '../ui/agents'
import { useView } from '../ui/context'
import { jobs, useBills, useOwed } from '../ui/data'
import { CreditFields, creditOf, nth, readCredit, useKeys, useRemove, type Credit } from '../ui/forms'
import { Head } from '../ui/Head'
import { BackupSetting } from '../ui/backup'
import { IdleSetting } from '../ui/idle'
import { Icon } from '../ui/Icon'
import { SECTIONS, type Section } from '../ui/sections'
import { RowBones } from '../ui/skeleton'
import { LATEST, useScripts, useYears, versionLabel, YearForm } from '../ui/years'

export const Route = createFileRoute('/settings')({ component: Settings, head: () => ({ meta: [{ title: 'Settings | Financial Tracker' }] }) })

const Group = ({ title, note, children }: { title: string; note: string; children: ReactNode }) => (
  <section className="set"><div><h2>{title}</h2><p className="muted small">{note}</p></div><div className="panel">{children}</div></section>
)
const Row = ({ title, note, mark, onClick }: { title: string; note: string; mark?: ReactNode; onClick: () => void }) => (
  <button className="li" onClick={onClick}>{mark}<span><b>{title}</b><small>{note}</small></span><Icon n="r" /></button>
)

function Settings() {
  const { book, y, item, key, open, theme, flip, signOut, status, hidden, setHidden } = useView(), keys = useKeys(), tokens = useTokens(), years = useYears(), scripts = useScripts().data, ai = useAiKey(), remove = useRemove(), add = useAdd(), navigate = useNavigate()
  const [type, setType] = useState(CREDIT), [credit, setCredit] = useState(() => creditOf())
  const used = (f: 'card' | 'tag', n: string) => { const c = book.entries.filter((e) => e[f] === n).length; return c ? `${count(c)} in ${y}` : `not used in ${y}` }
  // Asks for this year's sheet, and from December for next year's.
  const now = today(), soon = [now.y, ...(now.m === 12 ? [now.y + 1] : [])].find((x) => !years.data?.some((l) => l.year === x))
  // Said under a hidden section that still has something in it.
  const bills = useBills().data ?? [], counts = hidden.has('forecast') ? undefined : 'Hidden. The ones you saved still count in Card forecast.'
  const kept: Partial<Record<Section, string>> = { emi: bills.some(isEmi) ? counts : undefined, recurring: bills.some((b) => !isEmi(b) && !isSalary(b)) ? counts : undefined, collect: useOwed().data?.some((c) => !c.got) ? 'Hidden. The email on the 1st still lists what is on it.' : undefined }
  return (
    <>
      <Head title="Settings" period={false} />
      <div className="sets">
        <Group title="Fake data" note="Shows made-up records on every page of this browser, so nobody sees yours. What you change while it is on is not saved.">
          <div className="li fakerow"><span><b>{FAKE ? 'Fake data is shown' : 'Your own records are shown'}</b><small className="muted">{FAKE ? 'It stays on until you turn it off here.' : 'The figures are different each time you turn it on.'}</small></span>
            <button className="btn primary" disabled={status === 'Saving'} onClick={() => setFake(!FAKE)}>{FAKE ? 'Show my records' : 'Show fake data'}</button></div>
        </Group>
        {LOCAL && <Group title="Backup" note="This app keeps your records on this device, encrypted. Your changes go to the Google Sheet when a backup is due and the app is open. Back up before you remove the app.">
          <BackupSetting />
        </Group>}
        <Group title="Sections" note="Untick the ones you don't use. They leave the menu and the other pages of this browser, and nothing is deleted from your sheet.">
          {SECTIONS.map((s) => (
            <label className="li check" key={s.id}><input type="checkbox" checked={!hidden.has(s.id)} onChange={(e) => setHidden(s.id, !e.target.checked)} />
              <span><b>{s.label}</b><small className="muted">{(hidden.has(s.id) && kept[s.id]) || s.note}</small></span></label>
          ))}
        </Group>
        <Group title="My keys" note="Any of these signs you in. Select one to rename or remove it.">
          {keys.isPending && <RowBones n={2} tap />}{keys.error && <p className="li muted">Your keys could not be loaded.</p>}
          {keys.data?.keys.map((k) => <Row key={k.id} title={k.name} onClick={() => key(k.id)} note={`${k.kind}. Added ${date(k.created)}${k.current ? ', in use now' : k.used ? `, last used ${date(k.used)}` : ''}.`} />)}
          {keys.data?.links.map((l) => <a className="li" key={l.href} href={l.href}>{l.label}</a>)}
        </Group>
        <Group title="Automatic sign-out" note="Signs you out when nothing is done on the website for this long, also when it is closed. It holds on all your devices.">
          <IdleSetting />
        </Group>
        <Group title="Cards" note="The type decides where a card is listed when you add an expense. Select one to see all its entries. Edit a credit card to change its bill cycle, due date and limit.">
          <form className="li addcard" noValidate onSubmit={(e) => add(e, 'card', type === CREDIT ? credit : undefined, () => setCredit(creditOf()))}><input className="field" name="v" placeholder="New card name" aria-label="New card name" autoComplete="off" maxLength={60} required />
            <select className="field" name="type" aria-label="Type of new card" value={type} onChange={(e) => setType(e.target.value)}><Options of={TYPES} /></select>{type === CREDIT && <div className="newcredit"><CreditFields value={credit} onChange={setCredit} /></div>}<button className="btn primary">Add card</button></form>
          {book.cards.map((c) => (
            <div className="cardrow" key={c.name}>
              <Row mark={<Bank card={c.name} type={c.type} />} title={c.name} note={`${c.type || 'Type not set'}, ${hasDates(c) ? `bill cycle ${nth(c.bill)}, due date ${nth(c.due)}${c.max ? `, limit ${inr(c.max)}` : ''}` : used('card', c.name)}`} onClick={() => void navigate({ to: '/card', search: { card: c.name } })} />
              <button className="btn" onClick={() => item('card', c.name)} aria-label={`Edit ${c.name}`}>Edit</button>
            </div>
          ))}
        </Group>
        <Group title="Bank logos" note="A card shows the logo of the bank in its name. A new bank starts with its initials. Select one to use its real logo. To change a single card, edit that card.">
          {book.logos.filter((l) => !l.card).sort((a, b) => a.name.localeCompare(b.name)).map((l) => <Row key={l.name} mark={<Bank logo={l} />} title={l.name} note={logoNote(l, book.cards.filter((c) => logoFor(book.logos, c) === l).length)} onClick={() => open((c) => <LogoForm logo={l} close={c} />)} />)}
          <button className="li add-row" onClick={() => open((c) => <LogoForm close={c} />)}>Add a logo</button>
        </Group>
        <Group title="Coding agents" note="Claude Code, Claude Desktop, Cursor and others can work with your entries using a token instead of signing in.">
          {tokens.isPending && <RowBones n={1} tap />}{tokens.error && <p className="li muted">Your tokens could not be loaded.</p>}
          {tokens.data?.map((t) => <Row key={t.id} title={t.name} note={tokenNote(t)} onClick={() => open((c) => <TokenForm token={t} close={c} />)} />)}
          <button className="li add-row" onClick={() => open((c) => <NewTokenForm close={c} />)}>Connect an agent</button>
        </Group>
        {!(hidden.has('forecast') && hidden.has('emi')) && <Group title="Statement reading" note="The AI that reads a card statement after you black out your details. The key is kept encrypted, and only the server can open it.">
          {ai.isPending ? <RowBones n={1} tap /> : ai.error ? <p className="li muted">This could not be loaded.</p>
            : <Row title="OpenRouter key" note={ai.data?.saved ? `Saved on ${date(ai.data.saved)}. Select to replace or remove it.` : 'Not added yet'} onClick={() => open((c) => <AiKeyForm close={c} />)} />}
        </Group>}
        <Group title="Activity" note="Who added, changed or deleted what, and entries deleted in the last 30 days.">
          <Link className="li" to="/activity">See activity and deleted entries</Link>
        </Group>
        <Group title="Tags" note="Shared by income and expenses. Select a tag to rename it.">
          <form className="li" onSubmit={(e) => add(e, 'tag')}><input className="field" name="v" placeholder="New tag, such as Health insurance" aria-label="New tag" autoComplete="off" maxLength={60} required /><button className="btn primary">Add tag</button></form>
          <div className="tags">{book.tags.map((t) => (
            <span className="chip" key={t}><button onClick={() => item('tag', t)} data-tip={used('tag', t)} aria-label={`Rename ${t}`}>{t}</button><button onClick={() => remove('tag', t)} aria-label={`Remove ${t}`}><Icon n="x" /></button></span>
          ))}</div>
        </Group>
        <Group title="Years" note="Each year has its own Google Sheet, linked by the Apps Script inside it. Select one to change its link.">
          {years.isPending && <RowBones n={1} tap />}{years.error && <p className="li muted">Your years could not be loaded.</p>}
          {years.data?.map((l) => (
            <div className="cardrow sheetrow" key={l.year}>
              <Row title={String(l.year)} note={[l.year === y && !book.missing ? count(book.entries.length) : 'Linked', versionLabel(scripts?.find((s) => s.year === l.year)?.version)].filter(Boolean).join(', ')} onClick={() => open((c) => <YearForm year={l.year} close={c} />)} />
              {!FAKE && <a className="btn" href={sheetUrl(l.sheet)} target="_blank" rel="noreferrer" aria-label={`Open the ${l.year} sheet`}>Open</a>}
            </div>
          ))}
          {scripts?.some((s) => s.version !== null && s.version < LATEST) && <p className="li small warn">A sheet has an older script, so some things cannot be saved in it. In that sheet, choose Extensions &gt; Apps Script and paste in the latest Code.gs. Then choose Deploy &gt; Manage deployments &gt; Edit, set the version to New version, and select Deploy.</p>}
          {years.data && soon && <p className="li muted small">{soon} has no sheet yet. Link one so you can record it.</p>}
          <button className="li add-row" onClick={() => open((c) => <YearForm close={c} />)}>Link a year</button>
        </Group>
        <section className="set mob"><div className="tags">{SECTIONS.filter((s) => !hidden.has(s.id)).map((s) => <Link className="btn" key={s.id} to={s.to}>{s.label}</Link>)}<button className="btn" onClick={flip}>Use {theme === 'dark' ? 'light' : 'dark'} mode</button><button className="btn" onClick={signOut}>Sign out</button></div><p className="ver num">Version {__APP_VERSION__}</p></section>
      </div>
    </>
  )
}

function useAdd() {
  const { book, save, toast } = useView()
  return (e: FormEvent<HTMLFormElement>, kind: ListKind, credit?: Credit, done?: () => void) => {
    e.preventDefault()
    const form = e.currentTarget, d = new FormData(form), name = String(d.get('v')).trim()
    if (!name) return
    if ((kind === 'card' ? book.cards.map((c) => c.name) : book.tags).some((x) => same(x, name))) return toast(`${name} is already there`)
    const more = credit ? readCredit(credit) : {}
    if (typeof more === 'string') return toast(more)
    save(jobs.list({ op: 'save', kind, name, type: String(d.get('type') ?? ''), ...more }))
    toast(`Added ${name}`)
    form.reset()
    done?.()
  }
}
