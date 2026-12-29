import { env } from 'cloudflare:workers'
import { logoFor, missingLogos, MAX_SVG, place, tight } from '../lib/logos'
import { CREDIT } from '../lib/cards'
import { budgetOf } from '../lib/format'
import { EVERY, same, type Activity, type Bill, type BillInput, type Book, type Card, type Entry, type ListChange, type ListKind, type Lists, type Logo, type Owed, type OwedInput, type Statement, type StatementInput, type Was, type YearLink } from '../lib/types'
import { deleteSecret, putSecret } from './secrets.server'
import { addYear, ask, isScript, Known, readYears, secretName, secretOf, send, sheet } from './sheet.server'

interface Alias { kind: ListKind; old: string; name: string }
type SheetBook = Pick<Book, 'cards' | 'tags' | 'budgets' | 'entries'> & { aliases: [string, string][] }

/* ---------- cards and tags ---------- */

export async function readLists(): Promise<Lists & { aliases: Alias[] }> {
  const [cards, tags, aliases] = await env.DB.batch<any>([
    env.DB.prepare('SELECT name, type, bill, due, max FROM cards ORDER BY pos'),
    env.DB.prepare('SELECT name FROM tags ORDER BY pos'),
    env.DB.prepare('SELECT kind, old, name FROM aliases'),
  ])
  return { cards: cards.results, tags: tags.results.map((t: { name: string }) => t.name), aliases: aliases.results }
}

async function writeLists(l: Lists & { aliases: Alias[] }) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM cards'), env.DB.prepare('DELETE FROM tags'), env.DB.prepare('DELETE FROM aliases'),
    ...l.cards.map((c, i) => env.DB.prepare('INSERT INTO cards (name, type, pos, bill, due, max) VALUES (?, ?, ?, ?, ?, ?)').bind(c.name, c.type, i, c.bill ?? 0, c.due ?? 0, c.max ?? 0)),
    ...l.tags.map((t, i) => env.DB.prepare('INSERT INTO tags (name, pos) VALUES (?, ?)').bind(t, i)),
    ...l.aliases.map((a) => env.DB.prepare('INSERT OR REPLACE INTO aliases (kind, old, name) VALUES (?, ?, ?)').bind(a.kind, a.old, a.name)),
  ])
}

const forSheet = (l: Lists & { aliases: Alias[] }) => ({ cards: l.cards, tags: l.tags, aliases: l.aliases.map((a) => [a.old, a.name]) })

/* ---------- bank logos: kept only here, as SVG text ---------- */

const addLogo = (l: Logo) => l.card ? env.DB.prepare('INSERT OR REPLACE INTO card_logos (card, svg, own) VALUES (?, ?, ?)').bind(l.name, l.svg, l.own ? 1 : 0)
  : env.DB.prepare('INSERT OR IGNORE INTO logos (name, svg, own) VALUES (?, ?, ?)').bind(l.name, l.svg, l.own ? 1 : 0)

/** Every logo. A card from a bank without one gets its initials drawn and saved first. */
export async function readLogos(cards: Card[]): Promise<Logo[]> {
  try {
    const [banks, single] = await env.DB.batch<{ name: string; svg: string; own: number }>([
      env.DB.prepare('SELECT name, svg, own FROM logos ORDER BY name'), env.DB.prepare('SELECT card AS name, svg, own FROM card_logos'),
    ])
    const logos: Logo[] = [...banks.results.map((r) => ({ ...r, own: !!r.own })), ...single.results.map((r) => ({ ...r, own: !!r.own, card: true }))], made = missingLogos(logos, cards)
    if (made.length) await env.DB.batch(made.map(addLogo))
    return [...logos, ...made]
  } catch (err) {
    // Logos are decoration, so a problem with them never keeps the entries from loading.
    console.error('logos failed', err instanceof Error ? err.name : '')
    return []
  }
}

/** Adds or replaces a logo. The drawing is rebuilt from its safe parts here, whoever sent it. */
export async function saveLogo(l: Logo & { old?: string }): Promise<Logo> {
  const svg = l.svg.length <= MAX_SVG ? place(l.svg, false) : null
  if (!svg) throw new Known('bad_svg')
  if (l.card) {
    const card = (await readLists()).cards.find((c) => same(c.name, l.name))
    if (!card) throw new Known('bad_card')
    const next = { name: card.name, svg, own: l.own, card: true }
    await addLogo(next).run()
    return next
  }
  if (!tight(l.name)) throw new Known('bad_text')
  const { results } = await env.DB.prepare('SELECT name FROM logos').all<{ name: string }>()
  if (l.old !== undefined && results.some((r) => tight(r.name) === tight(l.name) && !same(r.name, l.old!))) throw new Known('duplicate')
  const gone = results.filter((r) => tight(r.name) === tight(l.name) || (l.old && same(r.name, l.old)))
  const next = { name: l.name.trim(), svg, own: l.own }
  await env.DB.batch([...gone.map((r) => env.DB.prepare('DELETE FROM logos WHERE name = ?').bind(r.name)), addLogo(next)])
  return next
}
export const removeLogo = (l: Pick<Logo, 'name' | 'card'>) => env.DB.prepare(l.card ? 'DELETE FROM card_logos WHERE card = ?' : 'DELETE FROM logos WHERE name = ?').bind(l.name).run()
/** The logo one card shows. */
export const cardLogo = async (card: Card) => logoFor(await readLogos([card]), card)

const empty = (l: Lists) => !l.cards.length && !l.tags.length

export async function changeList(c: ListChange, by: string): Promise<Lists> {
  let l = await readLists()
  // Nothing here yet: take what the sheet may already have first, so this change cannot wipe it.
  if (empty(l)) {
    await readBook(new Date().getFullYear())
    l = await readLists()
  }
  const isCard = c.kind === 'card'
  const what = c.op === 'remove' ? `Removed ${c.kind} ${c.name}` : !c.old ? `Added ${c.kind} ${c.name}` : c.old === c.name ? `Changed ${c.kind} ${c.name}` : `Renamed ${c.kind} ${c.old} to ${c.name}`
  const items: Card[] = isCard ? l.cards : l.tags.map((name) => ({ name, type: '' }))
  if (c.op === 'remove') {
    const left = items.filter((x) => !same(x.name, c.name))
    if (!left.length) throw new Known('last_one')
    items.splice(0, items.length, ...left)
  } else {
    if (items.some((x) => same(x.name, c.name) && !(c.old && same(x.name, c.old)))) throw new Known('duplicate')
    const at = c.old ? items.findIndex((x) => same(x.name, c.old!)) : -1, type = isCard ? (c.type ?? '') : ''
    // Only a credit card has dates and a limit. A change that does not mention them leaves them as they are.
    const item: Card = { name: c.name, type, ...(type === CREDIT ? { bill: c.bill ?? items[at]?.bill ?? 0, due: c.due ?? items[at]?.due ?? 0, max: c.max ?? items[at]?.max ?? 0 } : {}) }
    if (c.old && at < 0) throw new Known('changed')
    if (at >= 0) items[at] = item
    else items.splice(c.pos ?? items.length, 0, item)
    // The name is in use again, so it must not point elsewhere. After a rename, old spellings follow the new name.
    l.aliases = l.aliases.filter((a) => a.kind !== c.kind || !same(a.old, c.name))
    if (c.old && !same(c.old, c.name)) {
      l.aliases = l.aliases.map((a) => (a.kind === c.kind && same(a.name, c.old!) ? { ...a, name: c.name } : a))
      l.aliases.push({ kind: c.kind, old: c.old, name: c.name })
    }
  }
  const next = { cards: isCard ? items : l.cards, tags: isCard ? l.tags : items.map((x) => x.name), aliases: l.aliases }
  // Every linked sheet gets the same lists.
  for (const link of await readYears()) await ask(link, 'saveLists', { ...forSheet(next), what }, by)
  await writeLists(next)
  // A removed card keeps its logo, because its past entries still show it.
  if (isCard && c.op === 'save' && c.old && !same(c.old, c.name)) {
    await env.DB.batch([env.DB.prepare('DELETE FROM card_logos WHERE card = ?').bind(c.name), env.DB.prepare('UPDATE card_logos SET card = ? WHERE card = ?').bind(c.name, c.old)])
  }
  return { cards: next.cards, tags: next.tags }
}

/** Whether a list already is what a change would make it: the name is there, and the one it had before is not. */
export async function hasItem(c: ListChange) {
  const l = await readLists(), names = c.kind === 'card' ? l.cards.map((x) => x.name) : l.tags, has = (n: string) => names.some((x) => same(x, n))
  return c.op === 'save' && has(c.name) && !(c.old && !same(c.old, c.name) && has(c.old))
}

/* ---------- years: only the links are kept here ---------- */

export { readYears }

/** The version of each year's script. 0 is one from before scripts had a version, and null means that it did not answer. */
export const readScripts = async () => Promise.all((await readYears()).map(async (l) => ({ year: l.year, version: await ask<number>(l, 'version', {}).catch((err) => (err instanceof Known && err.message === 'bad_request' ? 0 : null)) })))

/** Links a year to the Apps Script inside its Google Sheet. The script gives a blank sheet its tabs and refuses one it cannot use, so a bad link or a wrong secret is never saved. Without a secret, the saved one is kept. */
export async function saveYear({ year, script, secret }: Pick<YearLink, 'year' | 'script'> & { secret?: string }, by: string) {
  if (!isScript(script)) throw new Known('bad_script')
  const all = await readYears(), old = all.find((x) => x.year === year), others = all.filter((x) => x.year !== year)
  if (others.some((x) => x.script === script)) throw new Known('same_script')
  const key = secret ?? (await secretOf({ year, script }))
  if (!key) throw new Known('no_secret')
  // Encrypted before the sheet is touched, so nothing has changed if it can not be. The practice sheet's own secret stays in .dev.vars.
  const keep = secret ? [await putSecret(secretName(year), secret)] : []
  const before = old && old.script !== script ? await secretOf(old).catch(() => null) : null
  // A new year starts with last December's budget. Not being able to read it must not stop the link.
  const budget = !old && others.some((x) => x.year === year - 1) ? await sheet<SheetBook>('list', { year: year - 1 }).then((b) => budgetOf(b, 12), () => 0) : 0
  const { sheet: id } = await send<{ sheet?: string }>(script, key, 'link', { year, budget, ...forSheet(await readLists()) }, by, 240_000)
  if (!id) throw new Known('old_script')
  if (others.some((x) => x.sheet === id)) { await forget({ year, script }, key); throw new Known('same_sheet') }
  await env.DB.batch([addYear({ year, sheet: id, script }), ...keep])
  if (old && old.script !== script) await forget(old, before)
}
export async function removeYear(year: number) {
  const old = (await readYears()).find((l) => l.year === year)
  const secret = old ? await secretOf(old).catch(() => null) : null
  await env.DB.batch([env.DB.prepare('DELETE FROM years WHERE year = ?').bind(year), deleteSecret(secretName(year))])
  if (old) await forget(old, secret)
}
/** Tells a script to stop its hourly work on a year. It may no longer exist, which is fine. */
const forget = (l: Pick<YearLink, 'year' | 'script'>, secret: string | null | undefined) => send(l.script, secret, 'unlink', { year: l.year }).catch(() => {})

/* ---------- entries: always read from and written to the Google Sheet. Nothing about them is kept on Cloudflare. ---------- */

export async function readBook(year: number): Promise<Book> {
  let lists = await readLists()
  const links = await readYears(), years = links.map((l) => l.year), link = links.find((l) => l.year === year)
  // A year without a sheet has nothing recorded. That is an answer, not an error.
  if (!link) return { year, missing: true, years, budgets: Array(12).fill(null), entries: [], cards: lists.cards, tags: lists.tags, logos: await readLogos(lists.cards) }
  let read = await sheet<SheetBook>('list', { year })
  if (!empty(lists) && empty(read)) {
    // A new sheet has no cards or tags. Send ours, then read again so past entries get their payment types.
    await ask(link, 'saveLists', { ...forSheet(lists), what: 'Cards and tags sent from the website' })
    read = await sheet<SheetBook>('list', { year })
  } else if (empty(lists) && !empty(read)) {
    lists = { cards: read.cards, tags: read.tags, aliases: read.aliases.map(([old, name]) => ({ kind: read.tags.some((t) => same(t, name)) ? 'tag' : 'card', old, name })) }
    await writeLists(lists)
  }
  return { year, years, budgets: read.budgets, entries: read.entries, cards: lists.cards, tags: lists.tags, logos: await readLogos(lists.cards) }
}

/** collect is what someone owes for the expense, or a list when it is split. null takes it off the list, and undefined leaves it as it is. */
export const saveEntry = (year: number, entry: Entry, was: Was | undefined, by: string, collect?: OwedInput | OwedInput[] | null) =>
  sheet(was ? 'update' : 'add', { year, entry, was, collect }, by).catch(async (err) => {
    // A script before version 14 refuses a list, and saves nothing.
    if (Array.isArray(collect) && err instanceof Known && (err.message === 'bad_request' || err.message === 'bad_date') && ((await readScripts()).find((s) => s.year === year)?.version ?? 99) < 14) throw new Known('old_split')
    throw err
  })
export const removeEntry = (year: number, kind: string, id: string, was: Was, by: string) => sheet('remove', { year, kind, id, was }, by)
export const restoreEntry = (year: number, id: string, by: string) => sheet<{ entry: Entry }>('restore', { year, id }, by)
export const setBudget = (year: number, month: number, amount: number, by: string) => sheet('setBudget', { year, month, amount }, by)

/** What is owed in every linked year, because money spent in December is often collected in January. */
export const readOwed = async () => (await Promise.all((await readYears()).map(async ({ year }) => (await sheet<Omit<Owed, 'year'>[]>('collect', { year })).map((c): Owed => ({ ...c, year }))))).flat()
export const saveOwed = (year: number, item: OwedInput, by: string) => sheet('saveCollect', { year, item }, by)
export const dropOwed = (year: number, id: string, by: string) => sheet('dropCollect', { year, id }, by)
/** Adds the income first, then ticks it off. Both can be repeated safely, so a retry never adds the income twice. */
export async function receive(year: number, id: string, incomeYear: number, income: Entry, by: string) {
  const pad = (n: number) => String(n).padStart(2, '0')
  await saveEntry(incomeYear, income, undefined, by)
  try {
    await sheet('collected', { year, id, inc: income.id, on: `${incomeYear}-${pad(income.m)}-${pad(income.d)}` }, by)
  } catch (err) {
    // It was taken off the list or moved back meanwhile, so the income must not stay.
    if (err instanceof Known && err.message === 'changed') await sheet('remove', { year: incomeYear, kind: 'inc', id: income.id }, by)
    throw err
  }
}
export async function unreceive(year: number, id: string, incomeYear: number, inc: string, by: string) {
  await sheet('remove', { year: incomeYear, kind: 'inc', id: inc }, by)
  await sheet('uncollected', { year, id }, by)
}
/** Payments that come back, from every linked year. Each stays in the sheet it was added to. */
export async function readBills() {
  const [years, { aliases }] = await Promise.all([readYears(), readLists()])
  // An EMI's card may have been renamed since.
  const now = (via?: string) => via && (aliases.find((a) => a.kind === 'card' && same(a.old, via))?.name ?? via)
  return (await Promise.all(years.map(async ({ year }) => (await sheet<BillInput[]>('bills', { year })).map((b): Bill => ({ ...b, via: now(b.via), year }))))).flat()
}
export async function saveBill(year: number, item: BillInput, by: string) {
  const saved = await sheet<{ card?: boolean; via?: string; tag?: string; cost?: boolean }>('saveBill', { year, item }, by).catch((err) => { throw err instanceof Known && err.message === 'bad_request' && !EVERY.includes(item.every) ? new Known('old_script') : err }) // a script before version 12 knows only the usual numbers of months
  // An older script leaves these out. Without the credit card, the forecast would count the payment twice.
  if ((item.card && !saved.card) || (item.via && !saved.via) || (item.tag && !saved.tag)) throw new Known('old_script')
  if (item.cost && !saved.cost) throw new Known('old_cost')
}
export const dropBill = (year: number, id: string, by: string) => sheet('dropBill', { year, id }, by)

/** Card statements, from every linked year. A script from before statements existed simply has none. */
export const readStatements = async () => (await Promise.all((await readYears()).map(async ({ year }) => (await sheet<StatementInput[]>('statements', { year }).catch(older([]))).map((s): Statement => ({ ...s, year }))))).flat()
export const saveStatement = (year: number, item: StatementInput, by: string) => sheet('saveStatement', { year, item }, by).catch((err) => { throw err instanceof Known && err.message === 'bad_request' ? new Known('old_script') : err })
export const dropStatement = (year: number, id: string, by: string) => sheet('dropStatement', { year, id }, by)
const older = <T,>(none: T) => (err: unknown): T => { if (err instanceof Known && err.message === 'bad_request') return none; throw err }

export const readActivity = (year: number) => sheet<Activity>('activity', { year })
