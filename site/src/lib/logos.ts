import { same, type Card, type Logo } from './types'

/* Bank logos, shared by the website, the server and the agents' tools. They are kept in the database as SVG text. */

/** Letters and numbers only, so "Axis Ace+" and "axis ace plus" compare equal. */
export const plain = (v: string) => v.toLowerCase().replace(/\+/g, ' plus ').replace(/&/g, ' and ').replace(/['\u2019]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
export const tight = (v: string) => plain(v).replace(/ /g, '')

/** Initials and a colour close to the bank's own, for drawing a tile. Names are found anywhere in a card's name. */
const KNOWN: [name: string, letters: string, color: string, also?: string[]][] = [
  ['HDFC', 'H', '#004c8f'], ['ICICI', 'I', '#ae282e'], ['SBI', 'SBI', '#1a5fd0', ['State Bank of India']], ['IndusInd', 'II', '#98272a'], ['OneCard', '1', '#0398f8'],
  ['Axis', 'A', '#97144d'], ['Kotak', 'K', '#d5151d'], ['IDFC First', 'IDFC', '#9d1d27', ['IDFC']], ['Federal', 'F', '#004a98'], ['RBL', 'RBL', '#21409a'],
  ['AU Bank', 'AU', '#6d2c7f', ['AU Small Finance', 'AU Small Finance Bank']], ['HSBC', 'HSBC', '#c8000f'], ['Standard Chartered', 'SC', '#0b62c4'], ['American Express', 'AE', '#006fcf', ['Amex']], ['Citi', 'C', '#003b70', ['Citibank']],
  ['DBS', 'DBS', '#d9261c'], ['PNB', 'PNB', '#a20e37', ['Punjab National']], ['Bank of Baroda', 'BoB', '#d9541e', ['BOB']], ['Canara', 'C', '#0078b8'], ['Union Bank', 'U', '#c8202f'],
  ['Bank of India', 'BOI', '#00529c', ['BOI']], ['Indian Bank', 'IB', '#1c3f94'], ['Central Bank', 'CBI', '#b01c2e'], ['IDBI', 'IDBI', '#00795f'], ['Bandhan', 'B', '#b3202c'], ['South Indian', 'SIB', '#b01116'],
]
const COLORS = ['#1f5fbf', '#0b7a6f', '#7a3fb0', '#b03a6b', '#a85210', '#3c6e1f', '#8c2f39', '#46566b']
const VAGUE = new Set('my the new old a an bank card credit debit atm rupay visa mastercard platinum gold silver joint second first'.split(' '))

const has = (words: string[], name: string) => {
  const want = tight(name)
  return !!want && words.some((_, i) => { let run = ''; for (let j = i; j < words.length && run.length < want.length; j++) run += words[j]; return run === want })
}
const longest = <T,>(all: T[], name: (x: T) => string) => all.reduce<T | undefined>((a, b) => (a && tight(name(a)).length >= tight(name(b)).length ? a : b), undefined)

/** The bank in a card's name. An unknown one is taken from the first telling word, but only for credit and debit cards. */
export function bankIn({ name, type }: Card): string {
  const words = plain(name).split(' ')
  const known = longest(KNOWN.flatMap(([n, , , also = []]) => [n, ...also].filter((x) => has(words, x)).map((found) => ({ n, found }))), (x) => x.found)
  if (known) return known.n
  if (type !== 'Credit card' && type !== 'Debit card') return ''
  return name.split(/[^\p{L}\p{M}\p{N}]+/u).find((w) => w && !VAGUE.has(w.toLowerCase())) ?? ''
}

export function logoFor(logos: Logo[], card: Card): Logo | undefined {
  const only = logos.find((l) => l.card && same(l.name, card.name))
  if (only) return only
  return bankLogo(logos, card)
}
/** The bank's logo, even when the card has one of its own. */
export function bankLogo(all: Logo[], card: Card): Logo | undefined {
  const logos = all.filter((l) => !l.card), words = plain(card.name).split(' '), direct = longest(logos.filter((l) => has(words, l.name)), (l) => l.name)
  if (direct) return direct
  const bank = tight(card.type === 'UPI' ? 'UPI' : bankIn(card))
  return bank ? logos.find((l) => tight(l.name) === bank) : undefined
}

export const letters = (bank: string) => KNOWN.find(([n]) => tight(n) === tight(bank))?.[1] ?? (/^[\p{Lu}\p{N}]{2,4}$/u.test(bank) ? bank : (/[\p{L}\p{N}]/u.exec(bank)?.[0] ?? '?').toUpperCase())
export const colorOf = (bank: string) => KNOWN.find(([n]) => tight(n) === tight(bank))?.[2] ?? COLORS[[...tight(bank)].reduce((h, c) => (h * 31 + c.codePointAt(0)!) % 9973, 7) % COLORS.length]
const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const START = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">'
/** Draws initials on a coloured tile. */
export const drawInitials = (text: string, color: string) => {
  const t = [...text].slice(0, 4), size = [15, 15, 11.5, 8.5, 7][t.length]
  return `${START}<rect width="24" height="24" rx="6" fill="${/^#[0-9a-f]{6}$/i.test(color) ? color : '#46566b'}"/><text x="12" y="${Math.round((12 + size * 0.355) * 100) / 100}" fill="#fff" font-family="system-ui,Segoe UI,Roboto,Arial,sans-serif" font-size="${size}" font-weight="700" text-anchor="middle">${esc(t.join(''))}</text></svg>`
}

/** Draws a tile for every bank that has none yet. Returns only the new ones. */
export function missingLogos(logos: Logo[], cards: Card[]): Logo[] {
  const made: Logo[] = []
  for (const c of cards) {
    if (logoFor([...logos, ...made], c)) continue
    const name = bankIn(c)
    if (name) made.push({ name, svg: drawInitials(letters(name), colorOf(name)), own: false })
  }
  return made
}
export const sameLogo = (a: Logo, b: Pick<Logo, 'name' | 'card'>) => !!a.card === !!b.card && same(a.name, b.name)
export const withLogos = (logos: Logo[], cards: Card[]) => [...logos, ...missingLogos(logos, cards)]

/* ---------- checking an SVG from a file or an agent ---------- */

export const MAX_SVG = 30_000
const TAGS = new Set('svg g path rect circle ellipse line polyline polygon defs clipPath mask linearGradient radialGradient stop text tspan use symbol style'.split(' '))
const SHAPES = new Set('path rect circle ellipse line polyline polygon text use'.split(' '))
const ATTRS = new Set(('id class style d x y x1 y1 x2 y2 cx cy r rx ry fx fy dx dy width height points viewBox preserveAspectRatio transform fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray '
  + 'clip-path clip-rule mask maskUnits clipPathUnits opacity offset stop-color stop-opacity gradientUnits gradientTransform spreadMethod href font-family font-size font-weight font-style letter-spacing text-anchor dominant-baseline').split(' '))
/** Nothing that loads, runs or reaches outside the drawing. Links may only point at parts of the same drawing. */
const unsafe = (v: string) => /[<>\\]|@|javascript:|data:|expression|\/\*/i.test(v) || /url\(\s*['"]?\s*[^#'"\s]/i.test(v) || /&(?!(amp|lt|gt|quot|apos|#\d{1,5});)/.test(v)

/** Rebuilds an SVG from the safe parts only. Returns null if it is not a drawing. */
export function cleanSvg(input: string): { box: string; body: string } | null {
  const text = input.trim().replace(/^\uFEFF/, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[^>[]*>/i, '').trim()
  if (!text || text.length > MAX_SVG * 4) return null
  const token = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/y
  const open: string[] = []
  let out = '', box = '', skip = 0, shapes = 0, done = false
  while (token.lastIndex < text.length) {
    const t = token.exec(text)
    if (!t || done) return null
    const [, end, tag, attrs, self, words] = t
    if (words !== undefined) {
      const inside = open[open.length - 1]
      if (!skip && (inside === 'text' || inside === 'tspan' || inside === 'style') && words.trim()) {
        if (unsafe(words.replace(/>/g, ''))) return null
        out += words
      }
      continue
    }
    if (end) {
      if (open.pop() !== tag) return null
      if (skip) skip--
      else if (open.length) out += `</${tag}>`
      if (!open.length) done = true
      continue
    }
    if (!open.length && tag !== 'svg') return null
    if (skip || !TAGS.has(tag)) {
      if (!self) { open.push(tag); skip++ }
      continue
    }
    const kept = new Map<string, string>()
    for (const a of attrs.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const key = a[1] === 'xlink:href' ? 'href' : a[1], value = (a[2] ?? a[3]).replace(/\s+/g, ' ').trim()
      if (ATTRS.has(key) && !unsafe(value) && (key !== 'href' || value.startsWith('#'))) kept.set(key, value.replace(/"/g, '&quot;'))
    }
    if (SHAPES.has(tag)) shapes++
    if (!open.length) {
      const size = (kept.get('viewBox') ?? `0 0 ${parseFloat(kept.get('width') ?? '')} ${parseFloat(kept.get('height') ?? '')}`).split(/[\s,]+/).map(Number)
      if (size.length !== 4 || !size.every(Number.isFinite) || size[2] <= 0 || size[3] <= 0) return null
      box = size.join(' ')
      // Colours and the like set on the outer tag still apply to everything inside.
      for (const k of ['viewBox', 'width', 'height', 'x', 'y', 'preserveAspectRatio']) kept.delete(k)
      out += `<g${[...kept].map(([k, v]) => ` ${k}="${v}"`).join('')}>`
    } else out += `<${tag}${[...kept].map(([k, v]) => ` ${k}="${v}"`).join('')}${self ? '/' : ''}>`
    if (!self) open.push(tag)
    else if (!open.length) return null
  }
  return done && shapes ? { box, body: out + '</g>' } : null
}

/** Puts a checked drawing on the same 24 by 24 tile as every other logo. white adds a white tile with a margin around it. */
export function place(input: string, white: boolean): string | null {
  const c = cleanSvg(input)
  if (!c) return null
  const svg = c.box === '0 0 24 24' && !white ? `${START}${c.body}</svg>`
    : `${START}${white ? '<rect width="24" height="24" rx="6" fill="#fff"/>' : ''}<svg ${white ? 'x="3" y="3" width="18" height="18"' : 'width="24" height="24"'} viewBox="${c.box}">${c.body}</svg></svg>`
  return svg.length <= MAX_SVG ? svg : null
}
