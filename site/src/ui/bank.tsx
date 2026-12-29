import { useState } from 'react'
import { bankIn, bankLogo, colorOf, drawInitials, letters, logoFor, MAX_SVG, place, sameLogo, tight } from '../lib/logos'
import { count } from '../lib/format'
import type { Card, Logo } from '../lib/types'
import { Seg, vars } from './bits'
import { useView } from './context'
import { jobs } from './data'
import { Form, useFocus } from './forms'

const uri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg.toWellFormed())}")`
const mark = (l: Logo) => l.card ? 'card-' + encodeURIComponent(l.name.trim().toLowerCase().toWellFormed()) : 'bank-' + encodeURIComponent(tight(l.name))
const PLAIN: Record<string, string> = { Cash: 'cash', 'Account transfer': 'account' }

/** Each logo is written into the page once, and every place that shows it refers to it by name. */
export const LogoStyles = ({ logos }: { logos: Logo[] }) => <style dangerouslySetInnerHTML={{ __html: logos.map((l) => `[data-b="${mark(l)}"]{--b:${uri(l.svg)}}`).join('') }} />

/** Finds the logo for a card, or a plain symbol for its payment type. */
export function useLogo() {
  const { book } = useView()
  return (name: string, type = '') => { const l = logoFor(book.logos, { name, type }); return l ? mark(l) : (PLAIN[type] ?? 'card') }
}
/** Sits in front of the card's name, which says the same, so screen readers skip it. */
export function Bank({ card = '', type, logo }: { card?: string; type?: string; logo?: Logo }) {
  const find = useLogo()
  return <i className="bk" data-b={logo ? mark(logo) : find(card, type)} aria-hidden="true" />
}
/** Cards with their logos, where the browser can show them in a menu. */
export function CardOptions({ of, type }: { of: readonly string[]; type: (card: string) => string | undefined }) {
  const logo = useLogo()
  return of.map((x) => <option key={x} data-b={logo(x, type(x))}>{x}</option>)
}

/** Adds a bank's logo, or changes one: drawn initials, or an SVG from a file or pasted in. With a card, it is for that card alone. */
export function LogoForm({ logo: given, card, close }: { logo?: Logo; card?: Card; close: () => void }) {
  const { book, save, toast } = useView(), logo = card ? book.logos.find((l) => sameLogo(l, { name: card.name, card: true })) : given, focus = useFocus(!logo && !card)
  const shown = card ? logoFor(book.logos, card) : logo, bank = card && bankLogo(book.logos, card)
  const [name, setName] = useState(card?.name ?? logo?.name ?? ''), [kind, setKind] = useState<'own' | 'initials'>(logo && !logo.own ? 'initials' : 'own')
  const [text, setText] = useState<string>(), [color, setColor] = useState<string>()
  const [source, setSource] = useState(''), [tile, setTile] = useState<'white' | 'full'>('white'), [error, setError] = useState('')
  const from = card ? bankIn(card) || name : name, initials = text ?? letters(from || '?'), shade = color ?? colorOf(from)
  const svg = kind === 'initials' ? drawInitials(initials || '?', shade) : source.trim() ? place(source, tile === 'white') : (logo?.own ? logo.svg : null)
  const cards = book.cards.filter((c) => name.trim() && logoFor([...book.logos.filter((l) => l !== logo), { name: name.trim(), svg: '', own: true }], c)?.svg === '').map((c) => c.name)

  const pick = async (f?: File) => {
    if (!f) return
    if (f.size > MAX_SVG * 4) return setError('That file is too large. Use a simple SVG under 120 KB.')
    setSource(await f.text())
    setError('')
  }
  const submit = () => {
    const n = name.trim()
    if (!card && !tight(n)) return setError("Enter the bank's name.")
    if (!card && book.logos.some((l) => l !== logo && !l.card && tight(l.name) === tight(n))) return setError('That bank already has a logo. Select it in the list to change it.')
    if (!svg) return setError(source.trim() ? 'That is not an SVG drawing this site can use.' : 'Choose an SVG file or paste one.')
    close()
    save(jobs.logo({ name: n, svg, own: kind === 'own', card: !!card }, logo?.name))
    toast(`Saved the ${n} logo`)
  }
  const remove = () => { close(); save(jobs.dropLogo(logo!)); toast(card ? `${card.name} ${bank ? `uses the ${bank.name} logo` : 'has no logo'} now` : `Removed the ${logo!.name} logo`, () => save(jobs.logo(logo!))) }

  return (
    <Form title={name && (card || logo) ? `${card?.name ?? logo!.name} logo` : 'Add a bank logo'} onSubmit={submit} close={close} error={error}
      buttons={<>{logo && (card || logo.own) && <button type="button" className={card && bank ? 'btn' : 'btn danger'} onClick={remove}>{card && bank ? `Use ${bank.name} logo` : 'Remove'}</button>}<button className="btn primary">Save logo</button></>}>
      <div className="logos" aria-hidden="true">{[64, 32, 20].map((s) => <i key={s} className="bk" data-b="card" style={vars({ width: s + 'px', height: s + 'px', borderRadius: s / 4 + 'px', ...(svg ?? (source.trim() ? undefined : shown?.svg) ? { '--b': uri(svg ?? shown!.svg) } : {}) })} />)}</div>
      {!card && <><label><span>Bank</span><input ref={focus} className="field" name="bank" maxLength={60} autoComplete="off" placeholder="Axis" value={name} onChange={(e) => { setName(e.target.value); setError('') }} /></label>
      <p className="muted small">{cards.length ? `Shown on ${cards.join(', ')}, and on any later card with ${name.trim()} in its name.` : 'Shown on every card with this in its name.'}</p></>}
      {card && <p className="muted small">Only for this card.{bank ? ` Other ${bank.name} cards keep the bank's logo.` : ''}</p>}
      <Seg value={kind} options={[['own', 'SVG logo'], ['initials', 'Initials']]} onChange={(v) => { setKind(v); setError('') }} />
      {kind === 'initials' ? (
        <div className="g2">
          <label><span>Letters, up to 4</span><input className="field" name="letters" maxLength={4} autoComplete="off" value={initials} onChange={(e) => setText(e.target.value)} /></label>
          <label><span>Colour</span><input className="field" type="color" name="color" value={shade} onChange={(e) => setColor(e.target.value)} /></label>
        </div>
      ) : (
        <>
          <label><span>SVG file</span><input className="field" type="file" name="file" accept=".svg,image/svg+xml" onChange={(e) => void pick(e.target.files?.[0])} /></label>
          <label><span>Or paste the SVG code</span><textarea className="field" name="svg" rows={3} spellCheck={false} placeholder="<svg ...>" value={source} onChange={(e) => { setSource(e.target.value); setError('') }} /></label>
          {source.trim() && <div><p className="lab">Background</p><Seg value={tile} options={[['white', 'White tile'], ['full', 'None']]} onChange={setTile} /></div>}
        </>
      )}
    </Form>
  )
}

export const logoNote = (l: Logo, cards: number) => `${l.own ? 'Logo' : 'Initials'}, ${cards ? `${count(cards).replace('entries', 'cards').replace('entry', 'card')}` : 'no cards yet'}`
