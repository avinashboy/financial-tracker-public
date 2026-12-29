import type * as api from '../api'
import type { Job } from './jobs'
import { addMonths, dayOf, nextTurn } from './bills'
import { cardBills, CREDIT } from './cards'
import { EMI_TAG, isEmi, scheduleOf, usual } from './emi'
import { daysIn, inr, mon, today, todayKey } from './format'
import { withLogos } from './logos'
import type { Activity, Bill, Book, Card, Emotion, Entry, Key, Owed, Statement, Token, YearLink } from './types'

/* Made-up records for the Fake data switch in Settings. They are made in the browser from a random number, and nothing in them comes from yours. */

const CARDS: Card[] = [
  { name: 'Blue Bank Gold', type: CREDIT, bill: 12, due: 2 }, { name: 'River Card Plus', type: CREDIT, bill: 20, due: 8 }, { name: 'Peak Rewards', type: CREDIT, bill: 5, due: 25 },
  { name: 'Metro Debit', type: 'Debit card' }, { name: 'UPI', type: 'UPI' }, { name: 'Account', type: 'Account transfer' }, { name: 'Cash', type: 'Cash' },
]
const TAGS = ['Self', 'Family', 'Friend', 'Brother', 'Colleague', 'Pet', 'Salary', 'Freelance', 'Gift', EMI_TAG, 'Other']
/** Name, lowest and highest amount, and how it mostly feels. */
const BUYS: [string, number, number, Emotion][] = [
  ['Vegetables', 80, 900, 'Neutral'], ['Lunch', 90, 650, 'Neutral'], ['Coffee', 40, 420, 'Positive'], ['Fuel', 200, 3200, 'Neutral'], ['Taxi', 90, 1400, 'Negative'], ['Groceries', 300, 6400, 'Neutral'], ['Dinner out', 500, 5200, 'Positive'],
  ['Movie tickets', 300, 1800, 'Positive'], ['Books', 200, 2400, 'Positive'], ['Medicine', 60, 2600, 'Negative'], ['Clothes', 600, 9500, 'Positive'], ['Pet food', 250, 3100, 'Neutral'], ['Haircut', 150, 900, 'Neutral'], ['Parking fine', 200, 2000, 'Negative'],
  ['Snacks', 20, 300, 'Neutral'], ['Laundry', 100, 700, 'Neutral'], ['Plants', 120, 1500, 'Positive'], ['Late fee', 100, 1200, 'Negative'],
]
const BIG: [string, number, number, Emotion][] = [['Furniture', 12000, 88000, 'Neutral'], ['Weekend trip', 9000, 74000, 'Positive'], ['Car repair', 7000, 52000, 'Negative'], ['New phone', 15000, 96000, 'Positive']]

const pad = (n: number) => String(n).padStart(2, '0')
const cents = (n: number) => Math.round(n * 100) / 100

interface Store { books: Book[]; bills: Bill[]; owed: Owed[]; statements: Statement[]; trash: Activity['trash']; history: Activity['history'] }
let store: Store | undefined, seed = 1
export const start = (n: number) => { seed = n }
const all = () => (store ??= make(seed))

function make(n: number): Store {
  const next = () => { n = (n + 0x6d2b79f5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const between = (a: number, b: number) => a + next() * (b - a), whole = (a: number, b: number) => Math.floor(between(a, b + 1)), one = <T>(l: readonly T[]) => l[Math.floor(next() * l.length)], round = (a: number, to: number) => Math.round(a / to) * to
  const now = today(), here = todayKey(), month = here.slice(0, 7), years = [now.y - 1, now.y]
  let ids = 0
  const id = () => `fake-${pad(++ids)}`
  const cards = CARDS.map((c) => (c.type === CREDIT ? { ...c, max: round(between(40000, 400000), 5000) } : c)), credit = cards.filter((c) => c.type === CREDIT)
  const books: Book[] = years.map((year) => ({ year, years, cards, tags: TAGS, logos: withLogos([], cards), budgets: Array.from({ length: 12 }, (_, i) => (!i || next() < 0.2 ? round(between(20000, 150000), 1000) : null)), entries: [] }))
  const put = (day: string, e: Omit<Entry, 'id' | 'm' | 'd'> & { id?: string }) => { const entry: Entry = { ...e, id: e.id ?? id(), m: Number(day.slice(5, 7)), d: Number(day.slice(8)) }; books.find((b) => b.year === Number(day.slice(0, 4)))?.entries.push(entry); return entry }
  const paidWith = (name: string) => { const c = cards.find((x) => x.name === name)!; return { card: c.name, type: c.type } }

  const salary = round(between(32000, 190000), 500)
  for (const y of years) for (let m = 1; m <= 12; m++) {
    // Some months are far above the others, and some far below.
    const size = one([0.35, 0.6, 1, 1, 1.4, 2.6]), day = (d: number) => `${y}-${pad(m)}-${pad(d)}`
    for (let d = 1; d <= daysIn(y, m) && day(d) <= here; d++) {
      if (d === 1) put(day(d), { k: 'inc', n: 'Monthly salary', a: salary, tag: 'Salary', note: 'Pay for the month' })
      if (next() < 0.05) put(day(d), { k: 'inc', n: one(['Website work', 'Logo design', 'Weekend class']), a: round(between(900, 42000), 50), tag: 'Freelance', note: 'Paid by transfer' })
      if (next() < 0.03) put(day(d), { k: 'inc', n: one(['Birthday money', 'Sold old bicycle', 'Cashback']), a: round(between(100, 9000), 10), tag: one(['Gift', 'Family', 'Other']), note: '' })
      for (let i = whole(0, 4); i > 0; i--) {
        const [name, low, high, feels] = next() < 0.012 ? one(BIG) : one(BUYS), a = Math.max(10, between(low, high) * size)
        put(day(d), { k: 'ex', n: name, a: next() < 0.2 ? cents(a) : Math.round(a), tag: name === 'Pet food' ? 'Pet' : next() < 0.6 ? 'Self' : one(['Family', 'Friend', 'Brother', 'Colleague', 'Other']), emo: next() < 0.65 ? feels : one(['Positive', 'Neutral', 'Negative']), ...paidWith(next() < 0.35 ? 'UPI' : one(cards).name) })
      }
    }
  }

  const bill = (kind: Bill['kind'], name: string, a: number, back: number, day: number, every: number, via: string, tag: string, more: Partial<Bill> = {}): Bill => ({ year: now.y, id: id(), kind, n: name, a, start: `${addMonths(month, -back)}-${pad(day)}`, every, times: 0, card: !!via, via, tag, ...more })
  const emi = (name: string, loan: number, rate: number, times: number, back: number, day: number, via: string) => {
    const r = rate / 100, a = Math.round((loan * r) / (1 - (1 + r) ** -times)), plan = scheduleOf(loan, rate, a, times)
    return bill('EMI', name, a, back, day, 1, via, '', { times, cost: plan ? { loan, rate, gst: via ? 18 : 0, fee: round(between(99, 1500), 1), ...plan } : undefined })
  }
  const bills = [
    bill('Salary', 'Salary', salary, 3, 1, 1, '', ''),
    bill('Subscription', 'Movie streaming', whole(149, 899), 9, whole(3, 27), 1, 'River Card Plus', 'Entertainment'), bill('Subscription', 'Music app', whole(59, 299), 7, whole(3, 27), 1, 'Blue Bank Gold', 'Entertainment'),
    bill('Bill', 'Home internet', whole(399, 2499), 10, whole(3, 27), 1, '', 'Internet'), bill('Bill', 'Phone plan', whole(199, 1499), 2, whole(3, 27), 3, '', 'Internet'), bill('Bill', 'Gym', whole(900, 6000), 4, whole(3, 27), 6, 'Peak Rewards', 'Health'),
    bill('Insurance', 'Health insurance', whole(6000, 38000), 8, whole(3, 27), 12, '', 'Health'), bill('Subscription', 'Online course', whole(1200, 9000), 13, whole(3, 27), 15, 'River Card Plus', 'Learning'),
    emi('Laptop', round(between(38000, 140000), 1000), 1.3, 12, whole(3, 8), 14, 'Blue Bank Gold'), emi('Scooter loan', round(between(60000, 180000), 1000), 0.9, 36, whole(6, 11), 5, ''), emi('Washing machine', round(between(14000, 52000), 500), 1.2, 9, whole(2, 6), 18, 'Peak Rewards'),
  ]
  for (const b of bills.filter((x) => x.kind !== 'Salary')) for (let i = 0; i < (nextTurn(b, here) ?? b.times); i++) {
    const day = dayOf(b, i)
    put(day, { id: isEmi(b) ? `${b.id}-${day.slice(0, 7).replace('-', '')}-${pad(++ids)}` : undefined, k: 'ex', n: b.n, a: usual(b, i), tag: isEmi(b) ? EMI_TAG : 'Self', emo: isEmi(b) ? 'Negative' : 'Neutral', ...paidWith(b.via || 'Account') })
  }

  // Every card bill that was due by now is paid.
  for (const b of cardBills(credit, books)) if (b.due <= here && b.left > 0) put(b.due, { k: 'ex', n: `${b.card.name} card bill`, a: b.left, tag: 'Self', emo: 'Negative', ...paidWith('Account') })

  const owe = (tag: string, what: string, late: number, got = ''): Owed => {
    const on = `${addMonths(month, -late)}-${pad(got || late ? whole(2, 26) : 1)}`, a = round(between(150, 18000), 10), c: Owed = { year: Number(on.slice(0, 4)), id: id(), tag, a, n: what, on, paid: one(['UPI', 'Cash', 'Peak Rewards']), due: addMonths(month, got ? 0 : 1 - late), got, ex: '', inc: '', turn: 0 }
    if (got) c.inc = put(got, { k: 'inc', n: `${tag} repaid`, a, tag, note: `For ${what}` }).id
    return c
  }
  const owed = [owe('Friend', 'Concert tickets', 1), owe('Brother', 'Train tickets', 2), owe('Colleague', 'Team lunch', 0), owe('Friend', 'Hotel room', 0), owe('Family', 'Gas cylinder', 1, `${month}-01`)]

  // One statement, for the last closed bill of a card. One purchase was not entered, and one has another amount.
  const statements: Statement[] = [], closed = cardBills(credit, books).filter((b) => b.to < here && b.bought.length > 2).pop()
  if (closed) {
    const lines: Statement['lines'] = closed.bought.map((x, i) => ({ day: x.day, n: x.e.n.toUpperCase(), a: i === 1 ? cents(x.e.a + 50) : x.e.a, kind: 'purchase' }))
    lines.push({ day: closed.to, n: 'AIRPORT PARKING', a: whole(200, 1900), kind: 'purchase' })
    const total = cents(lines.reduce((t, l) => t + l.a, 0))
    statements.push({ year: Number(closed.to.slice(0, 4)), id: id(), card: closed.card.name, made: closed.to, due: closed.due, from: closed.from, to: closed.to, total, minimum: Math.round(total / 20), before: 0, lines })
  }

  const said = (e: Entry) => `${e.n}, ${inr(e.a)}, ${e.d} ${mon(e.m)}, ${e.tag}`, HOUR = 3_600_000, t = Date.now(), who = ['Website (Home laptop)', 'Website (My phone)', 'Claude Code (Desk computer)']
  const latest = [...books[1].entries].sort((a, b) => b.m - a.m || b.d - a.d).slice(0, 14)
  const history = latest.map((e, i) => ({ at: t - (i * 7 + 2) * HOUR, by: one(who), action: i % 5 === 3 ? 'Changed' : 'Added', now: said(e), before: i % 5 === 3 ? said({ ...e, a: Math.round(e.a * 1.5) }) : '', id: e.id }))
  const trash = [0, 1].map((i) => { const at = t - (i * 50 + 20) * HOUR; return { at, by: who[i], until: at + 30 * 24 * HOUR, entry: { id: id(), k: 'ex' as const, m: now.m, d: 1, n: one(BUYS)[0], a: whole(90, 4000), tag: 'Self', emo: 'Neutral' as const, ...paidWith('UPI') } } })
  return { books, bills, owed, statements, trash, history }
}

/** What a change on screen does to the made-up records. It takes the place of sending it to the sheet, and lasts until the page is loaded again. */
export async function change(j: Job) {
  const s = all()
  if (j.apply) s.books = s.books.map((b) => (!j.year || b.year === j.year ? j.apply!(b) : b))
  if (j.owed) s.owed = j.owed(s.owed)
  if (j.bills) s.bills = j.bills(s.bills)
  if (j.statements) s.statements = j.statements(s.statements)
}

const DAY = 86_400_000, ago = (days: number) => Date.now() - days * DAY
/** For everything that would reach the sheet, the AI, or your keys and links. */
const no = async (): Promise<never> => { throw new Error('fake_data') }

/** One for each function in api.ts. TypeScript refuses this list when one is missing, so nothing real can get past it. */
export const fakeApi = {
  getBook: async ({ data: { year } }: { data: { year: number } }): Promise<Book> => { const l = all().books; return l.find((b) => b.year === year) ?? { ...l[1], year, missing: true, budgets: Array(12).fill(null), entries: [] } },
  getOwed: async () => all().owed,
  getBills: async () => all().bills,
  getStatements: async () => all().statements,
  getActivity: async ({ data: { year } }: { data: { year: number } }): Promise<Activity> => { const s = all(), b = s.books.find((x) => x.year === year); return year === today().y ? { history: s.history, trash: s.trash.filter((x) => !b?.entries.some((e) => e.id === x.entry.id)) } : { history: [], trash: [] } },
  getAgentLog: async () => [3, 9, 31].map((h, i) => ({ at: Date.now() - h * 3_600_000, agent: 'Claude Code', token: 'Desk computer', tool: ['list_entries', 'add_entry', 'Connected'][i], result: 'ok' })),
  getTokens: async (): Promise<Token[]> => [{ id: 'fake', name: 'Desk computer', access: 'read', created: ago(80), used: ago(1), agent: 'Claude Code' }],
  getKeys: async (): Promise<{ keys: Key[]; links: { href: string; label: string }[] }> => ({ keys: [{ id: 'fake-1', name: 'Home laptop', kind: 'Passkey', created: ago(200), used: ago(0), current: true }, { id: 'fake-2', name: 'My phone', kind: 'Passkey', created: ago(160), used: ago(4), current: false }], links: [] }),
  getAiKey: async () => ({ saved: ago(40) }),
  getYears: async (): Promise<YearLink[]> => all().books.map((b) => ({ year: b.year, sheet: '', script: '' })),
  getScripts: async () => all().books.map((b) => ({ year: b.year, version: __SCRIPT_VERSION__ })),
  putEntry: no, dropEntry: no, restoreEntry: no, putOwed: no, dropOwed: no, receiveOwed: no, unreceiveOwed: no, putBill: no, dropBill: no, putStatement: no, dropStatement: no, putBudget: no, putList: no, putLogo: no, dropLogo: no,
  readStatement: no, readEmiPdf: no, putAiKey: no, dropAiKey: no, putYear: no, dropYear: no, addToken: no, dropToken: no, putKey: no, dropKey: no, pushChanges: no, getBoxKey: no,
} satisfies Record<Exclude<keyof typeof api, 'shapes'>, (o: never) => Promise<unknown>>
