import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { FAKE, LOCAL, getBills, getBook, getOwed, getStatements, refresh, send } from '../source'
import { cardBills, CREDIT } from '../lib/cards'
import { apartOf, emisOf, plannedBills, plannedOf } from '../lib/emi'
import { change } from '../lib/fake'
import { today, todayKey } from '../lib/format'
import type { Job } from '../lib/jobs'
import type { Bill, Book, Owed, Statement } from '../lib/types'

const WORDS: Record<string, string> = {
  changed: 'This entry was changed in the sheet, so your change was not saved. The latest is shown now.',
  duplicate: 'That name is already used.', last_one: 'Keep at least one.', bad_svg: 'That file is not an SVG drawing this site can use.', busy: 'The sheet is busy. Try again in a moment.',
  no_answer: 'Google Sheets did not answer. Check your entry before trying again.', not_connected: 'The Google Sheet is not connected yet.',
  not_allowed: "The sheet refused the request. Its API secret under Settings > Years must be the same as API_SECRET in that sheet's script.", bad_card: 'That card is no longer in your list.', bad_tag: 'That tag is no longer in your list.',
  not_in_trash: 'That entry is no longer in the trash.', bad_date: 'That date is not in this year.', bad_year: 'There is no sheet for this year yet.',
  bad_script: 'That is not an Apps Script link. Use the Web app URL, which ends in /exec.',
  same_sheet: 'That script is inside a sheet already used for another year.', same_script: 'That script is already used for another year. Each year needs its own.', bad_layout: 'That sheet already holds something else. Use a blank Google Sheet, or one laid out like your 2026 sheet.',
  no_secret: 'Paste this sheet\'s API secret too. It is API_SECRET in the script, under Project Settings > Script properties.', sheet_locked: 'The saved API secret of this sheet can no longer be opened, because ENCRYPTION_KEY has changed. Select the year in Settings and paste it again.',
  ai_unset: 'There is no OpenRouter key yet. Add it in Settings.', ai_refused: 'OpenRouter no longer accepts your key. Replace it in Settings.',
  ai_wrong: 'OpenRouter does not accept this key, so it was not saved. Copy it again, or make a new one.', ai_unchecked: 'OpenRouter could not be reached to check the key, so it was not saved. Try again.',
  ai_locked: 'The saved OpenRouter key can no longer be opened, because ENCRYPTION_KEY has changed. Add the key again in Settings.', no_encryption: 'Nothing was saved. Set ENCRYPTION_KEY in the website\'s settings first, at least 32 characters long.',
  ai_credit: 'Your OpenRouter account has no credit left. Add some at openrouter.ai, then try again.', ai_later: 'OpenRouter has too many requests right now. Try again in a minute.', ai_failed: 'The AI could not read this PDF. Try again, or leave out pages that are not needed.', ai_long: 'This PDF is too long to read in one go. Leave out the pages that are not needed.',
  old_split: 'Nothing was saved, because the script in that year\'s Google Sheet is older and cannot keep a split. Paste in the latest code and publish a new version.',
  'Failed to fetch': 'There is no connection.', 'Load failed': 'There is no connection.', NetworkError: 'There is no connection.',
  back_up_first: 'Some changes are not in the Google Sheet yet. Choose Back up now in Settings first.',
  box_locked: 'The changes on this device can no longer be opened, because ENCRYPTION_KEY has changed. Set the old one again in the website\'s settings to back them up.',
  fake_data: 'Not while fake data is shown. Turn it off in Settings first.',
  no_sheet: 'That script is not inside a Google Sheet. Open your sheet, choose Extensions > Apps Script, and add the script there.', old_cost: 'Saved without its interest and GST, because the script in your Google Sheet is older. Paste in the latest code and publish a new version, then edit this EMI.', old_script: 'That script is an older version. Paste in the latest code and publish a new version.',
}
/** Set once the session has ended, so the warning about unsaved changes does not block the sign-in page. */
export const session = { ended: false }
/** Turns an error into a sentence. A lost session goes to the sign-in page. */
export function explain(err: unknown) {
  const text = (err instanceof Error ? err.message : '') + JSON.stringify(err ?? '')
  if (text.includes('signed_out')) { session.ended = true; location.assign('/login'); return 'Signing you out' }
  const code = Object.keys(WORDS).find((k) => text.includes(k))
  return code ? WORDS[code] : 'That did not work. Try again.'
}

/** The installed app reads and keeps records on the device, which needs no connection. Otherwise a change would wait in memory while offline, and be lost if the app is closed. */
const networkMode = LOCAL ? 'always' : 'online'

// Counts changes, so a reading of the sheet that began before a change never overwrites it on screen.
let epoch = 0

/** Reads the year from the Google Sheet, and again whenever you come back to the page. It is kept only in this tab's memory. */
export function useBook(year: number) {
  const qc = useQueryClient()
  const busy = () => qc.isMutating({ mutationKey: ['sheet'] }) > 0
  const q = useQuery({
    queryKey: ['book', year], staleTime: 60_000, gcTime: Infinity, networkMode, refetchOnWindowFocus: () => !busy(),
    queryFn: async () => {
      const at = epoch
      const b = await getBook({ data: { year } })
      return epoch === at && !busy() ? b : (qc.getQueryData<Book>(['book', year]) ?? b)
    },
  })
  useEffect(() => { if (q.error) explain(q.error) }, [q.error])
  return { book: q.data, error: q.data ? null : q.error, syncing: !!q.data && q.isFetching, syncError: q.error, retry: () => q.refetch() }
}

/** Reads what is on screen from the sheets now. Anything else is read when it is next shown. The installed app reads everything it keeps. */
export const readAgain = async (qc: QueryClient) => { await refresh(); await showAgain(qc) }
/** Shows what is kept in the installed app, or reads the sheets on the website. */
export const showAgain = (qc: QueryClient) => qc.invalidateQueries({ predicate: (q) => ['book', 'owed', 'bills', 'statements'].includes(q.queryKey[0] as string) }, { throwOnError: true })

/** A list that is kept in every year's sheet, read from all of them. */
function useList<T>(key: string, read: () => Promise<T[]>) {
  const qc = useQueryClient(), busy = () => qc.isMutating({ mutationKey: ['sheet'] }) > 0
  return useQuery({
    queryKey: [key], staleTime: 60_000, gcTime: Infinity, networkMode, refetchOnWindowFocus: () => !busy(),
    queryFn: async () => {
      const at = epoch, list = await read()
      return epoch === at && !busy() ? list : (qc.getQueryData<T[]>([key]) ?? list)
    },
  })
}
/** This year's entries, whichever year is on screen, and last year's until April. Then the credit cards and their bills, and the EMIs. */
export function useCards() {
  const { y, m } = today(), now = useBook(y), old = useBook(m < 4 ? y - 1 : y), read = useStatements(), bills = useBills().data ?? [], credit = now.book?.cards.filter((c) => c.type === CREDIT) ?? []
  const books = [...new Set([now.book, old.book])].filter((b): b is Book => !!b), ready = !!now.book && !!old.book && !read.isPending
  const emis = ready ? emisOf(bills, books, todayKey()) : []
  return { ready, books, bills, credit, emis, statements: read.data ?? [], made: ready ? cardBills(credit, books, read.data, [...plannedOf(emis, credit, todayKey()), ...plannedBills(bills, books, credit, todayKey())], apartOf(emis), new Set(emis.flatMap((e) => e.turns.flatMap((t) => t.paid.map((p) => p.e.id))))) : [], error: now.error ?? old.error, retry: () => { if (now.error) void now.retry(); if (old.error) void old.retry() } }
}
/** Everything there is to collect. */
export const useOwed = () => useList<Owed>('owed', () => getOwed())
/** Every payment that comes back, and the salary. */
export const useBills = () => useList<Bill>('bills', () => getBills())

/** Every card statement that was saved. */
export const useStatements = () => useList<Statement>('statements', () => getStatements())

/** Changes appear at once, are sent to the sheet one at a time, and are taken back if the sheet refuses. */
export function useSave(toast: (m: string) => void) {
  const qc = useQueryClient()
  const m = useMutation({
    mutationKey: ['sheet'], scope: { id: 'sheet' }, networkMode,
    mutationFn: (j: Job) => (FAKE ? change(j) : send(j)),
    onMutate: (j) => {
      epoch++
      const key = j.year ? ['book', j.year] : ['book']
      const before = [...qc.getQueriesData<unknown>({ queryKey: key }), ...qc.getQueriesData<unknown>({ queryKey: ['owed'] }), ...qc.getQueriesData<unknown>({ queryKey: ['bills'] }), ...qc.getQueriesData<unknown>({ queryKey: ['statements'] })]
      if (j.apply) qc.setQueriesData<Book>({ queryKey: key }, (b) => b && j.apply!(b))
      if (j.owed) qc.setQueryData<Owed[]>(['owed'], (l) => l && j.owed!(l))
      if (j.bills) qc.setQueryData<Bill[]>(['bills'], (l) => l && j.bills!(l))
      if (j.statements) qc.setQueryData<Statement[]>(['statements'], (l) => l && j.statements!(l))
      return before
    },
    onError: (err, _j, before) => {
      before?.forEach(([k, v]) => qc.setQueryData(k, v))
      toast(explain(err))
    },
    onSettled: (_d, err, j) => { epoch++; setTimeout(() => { if (err) void qc.invalidateQueries({ queryKey: ['book'] }); if (err || j.owed || !j.year) void qc.invalidateQueries({ queryKey: ['owed'] }); if (err || j.bills) void qc.invalidateQueries({ queryKey: ['bills'] }); if (err || j.statements || !j.year) void qc.invalidateQueries({ queryKey: ['statements'] }); void qc.invalidateQueries({ queryKey: ['activity'] }) }) },
  })
  return m.mutate
}

export { jobs } from '../lib/jobs'
export type { Job } from '../lib/jobs'
export type { QueryClient }
