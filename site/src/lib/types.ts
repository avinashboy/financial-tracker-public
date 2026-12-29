export type Kind = 'ex' | 'inc'
export type Emotion = 'Positive' | 'Neutral' | 'Negative'
export interface Entry {
  id: string; k: Kind; m: number; d: number; n: string; a: number; tag: string
  card?: string; type?: string; emo?: Emotion; note?: string
}
/** bill and due are for credit cards: the day of the month the bill is made, and the day it has to be paid. max is its credit limit. */
export interface Card { name: string; type: string; bill?: number; due?: number; max?: number }
/** A bank's logo. name is looked for in card names. own is false for initials the website drew.
 * With card set, it belongs to the one card of that name and is used instead of the bank's. */
export interface Logo { name: string; svg: string; own: boolean; card?: boolean }
export interface Lists { cards: Card[]; tags: string[] }
/** One year's sheet. budgets has one value per month: an amount, 0 for none, or null to follow the month before. */
export interface Book extends Lists { year: number; /** There is no sheet for this year, so nothing is recorded. */ missing?: boolean; years: number[]; budgets: (number | null)[]; entries: Entry[]; logos: Logo[] }
/** Where one year's records are. script is the web address of the Apps Script inside that year's Google Sheet. sheet is the sheet's ID, which the script reports, for the Open button. */
export interface YearLink { year: number; sheet: string; script: string }
export const sheetUrl = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`
export interface Key { id: string; name: string; kind: string; created: number; used: number | null; current: boolean }
export interface Token { id: string; name: string; access: 'read' | 'write'; created: number; used: number | null; agent: string }
export interface Activity {
  trash: { at: number; by: string; until: number; entry: Entry }[]
  history: { at: number; by: string; action: string; now: string; before: string; id: string }[]
}
/** Money someone still has to give back, or has given back. tag is that person. year is the sheet it is in. on is the day it was spent, due the month to ask for it (2027-01), and got the day it came in.
 * ex and inc are the IDs of the expense and the income. turn counts how often it was moved back, so each income has its own ID. */
export interface Owed { year: number; id: string; tag: string; a: number; n: string; on: string; paid: string; due: string; got: string; ex: string; inc: string; turn: number }
export type OwedInput = Pick<Owed, 'id' | 'tag' | 'a' | 'n' | 'on' | 'paid' | 'due' | 'ex'>
/** A payment that comes back, or the salary it comes out of. year is the sheet it is in. start is the day of the first payment (2027-01-05), every how many months lie between two, and times how many there are, or 0 for no end. card is true for one paid with a credit card, which goes on that card's bill. via is the name of that card, or empty when it was never chosen. tag is what it is for. These tags are only for recurring payments, and one exists as long as a payment has it. */
export interface Bill { year: number; id: string; kind: BillKind; n: string; a: number; start: string; every: number; times: number; card?: boolean; via?: string; tag?: string; cost?: Cost }
/** What an EMI costs. loan is what was borrowed, rate the interest in percent a month, gst the tax in percent on the interest and the fee, and fee what is charged once.
 * pays is each instalment without the GST, and interest the part of it that is interest. Both have one for every month. */
export interface Cost { loan: number; rate: number; gst: number; fee: number; pays: number[]; interest: number[] }
export type BillInput = Omit<Bill, 'year'>
export type LineKind = 'purchase' | 'fee' | 'refund' | 'payment'
export interface StatementLine { day: string; n: string; a: number; kind: LineKind }
/** One credit card statement, read from its PDF. made is the bill date, and from and to the days it covers. year is the sheet it is in.
 * total is what has to be paid, minimum the least that has to be, and before what was still open from the last bill. */
export interface Statement { year: number; id: string; card: string; made: string; due: string; from: string; to: string; total: number; minimum: number | null; before: number | null; lines: StatementLine[] }
export type StatementInput = Omit<Statement, 'year'>
/** What the AI read. Empty text is a date it could not find. */
export type StatementRead = Omit<StatementInput, 'id' | 'total'> & { total: number | null }
/** One EMI, as the AI read it from a PDF. first and next are due dates, and card a credit card's name. Empty or null is what the PDF does not say. rate is in percent a month. pays and interest are the whole repayment schedule, or empty. */
export interface EmiRead { n: string; a: number | null; first: string; next: string; total: number | null; left: number | null; card: string; loan: number | null; rate: number | null; gst: number | null; fee: number | null; pays: number[]; interest: number[] }
export type Was = Pick<Entry, 'm' | 'n' | 'd' | 'a'>
export type ListKind = 'card' | 'tag'
/** old is empty for a new item. pos puts a restored item back where it was. */
export type ListChange =
  | { op: 'save'; kind: ListKind; old?: string; name: string; type?: string; bill?: number; due?: number; max?: number; pos?: number }
  | { op: 'remove'; kind: ListKind; name: string }

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const EMOTIONS: Emotion[] = ['Positive', 'Neutral', 'Negative']
export const TYPES = ['Credit card', 'Debit card', 'UPI', 'Account transfer', 'Cash', 'Other']
/** The same list is in Code.gs. */
export const BILL_KINDS = ['Bill', 'EMI', 'Subscription', 'Insurance', 'Other', 'Salary'] as const
export type BillKind = (typeof BILL_KINDS)[number]
export const LINE_KINDS: LineKind[] = ['purchase', 'fee', 'refund', 'payment']
export const EVERY = [1, 2, 3, 6, 12]
/** The most months that can lie between two payments, for one with its own number. */
export const EVERY_MAX = 120
/** Tags that stand for a person. */
export const PEOPLE = ['Mom', 'Dad', 'Friend', 'Grandma', 'Grandpa', 'Relative', 'Family', 'Brother', 'Sister', 'Wife', 'Husband', 'Girlfriend', 'Boyfriend', 'Son', 'Daughter', 'Colleague', 'Driver']
export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
export const wasOf = (e: Entry): Was => ({ m: e.m, n: e.n, d: e.d, a: e.a })
