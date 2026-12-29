import {
  columnFilteringFeature, createColumnHelper, createFilteredRowModel, createPaginatedRowModel, createSortedRowModel,
  rowPaginationFeature, rowSortingFeature, tableFeatures, useTable, type ColumnFiltersState, type PaginationState, type SortingState,
} from '@tanstack/react-table'
import { useEffect, useMemo, useRef, useState } from 'react'
import { count, group, inr, mon, newest, pick, sum } from '../lib/format'
import { EMOTIONS, MONTHS, TYPES, type Entry, type Kind } from '../lib/types'
import { Bank, CardOptions, useLogo } from './bank'
import { Bars, Empty, Feeling, Options, Panel } from './bits'
import { useView } from './context'

const features = tableFeatures({
  columnFilteringFeature, rowSortingFeature, rowPaginationFeature,
  filteredRowModel: createFilteredRowModel(), sortedRowModel: createSortedRowModel(), paginatedRowModel: createPaginatedRowModel(),
})
const col = createColumnHelper<typeof features, Entry>()
const exact = (row: { getValue: (id: string) => unknown }, id: string, v: unknown) => row.getValue(id) === v
const columns = col.columns([
  col.accessor((e) => `${e.n} ${e.note ?? ''}`.toLowerCase(), { id: 'q', filterFn: (row, id, v: string) => String(row.getValue(id)).includes(v.trim().toLowerCase()) }),
  col.accessor((e) => e.m * 100 + e.d, { id: 'day', sortFn: (a, b) => newest(b.original, a.original) }),
  col.accessor((e) => e.a, { id: 'a', sortFn: (a, b) => a.original.a - b.original.a }),
  col.accessor((e) => e.type ?? '', { id: 'type', filterFn: exact }),
  col.accessor((e) => e.card ?? '', { id: 'card', filterFn: exact }),
  col.accessor((e) => e.emo ?? '', { id: 'emo', filterFn: exact }),
  col.accessor((e) => e.tag, { id: 'tag', filterFn: exact }),
  col.accessor((e) => mon(e.m), { id: 'month', filterFn: exact }),
])
const SIZES = [20, 30, 50, 100]

/** Page numbers with gaps (0), such as 1 … 6 7 8 … 26 */
export function pageNumbers(p: number, n: number) {
  const near = p <= 4 ? [2, 3, 4, 5] : p >= n - 3 ? [n - 4, n - 3, n - 2, n - 1] : [p - 1, p, p + 1]
  const k = n <= 7 ? Array.from({ length: n }, (_, i) => i + 1) : [...new Set([1, ...near, n])]
  return k.flatMap((x, i) => (i && x - k[i - 1] > 1 ? [0, x] : [x]))
}

/** A note, with its link to an expense on this site made short and clickable. */
function Note({ text }: { text: string }) {
  const at = text.indexOf(location.origin + '/expenses?'), link = at < 0 ? '' : text.slice(at).split(' ')[0]
  return link ? <>{text.slice(0, at)}<a className="link" href={link} onClick={(e) => e.stopPropagation()}>See the expense</a>{text.slice(at + link.length)}</> : <>{text}</>
}

/** one leaves out the card, on that card's own page. */
export function Rows({ rows, k, one, sort, onSort }: { rows: Entry[]; k: Kind; one?: boolean; sort?: string; onSort?: (id: string) => void }) {
  const { m, edit } = useView()
  const head = (label: string, id: string, c = '') => onSort
    ? <th className={c} aria-sort={sort === id ? 'descending' : undefined}><button onClick={() => onSort(id)}>{label}{sort === id ? ' ↓' : ''}</button></th>
    : <th className={c}>{label}</th>
  return (
    <table className="ent">
      <thead><tr><th>{k === 'ex' ? 'Name' : 'Source'}</th>{head('Day', 'day')}{head('Amount', 'a', 'r')}{k === 'ex' && <><th>Payment type</th>{!one && <th>Card</th>}<th>Emotion</th></>}<th>Tag</th>{k === 'inc' && <th>Notes</th>}</tr></thead>
      <tbody>
        {rows.map((e) => {
          const day = `${e.d} ${mon(e.m).slice(0, 3)}`
          return (
            <tr className="row" key={e.id} onClick={() => edit(e)}>
              <td><button className="nm">{e.n || 'No name'}</button>
                <span className="sub">{day}, {k === 'ex'
                  ? <>{(one || e.type !== e.card) && (e.type || 'Not set')}{one ? '' : e.type !== e.card && ', '}{one ? null : e.card ? <><Bank card={e.card} type={e.type} />{e.card}</> : 'Not set'}<br /><Feeling e={e.emo!} />, {e.tag || 'Not set'}</>
                  : <>{e.tag}{e.note && <><br /><Note text={e.note} /></>}</>}</span></td>
              <td className="num k hm">{m && !one ? e.d : day}</td><td className="r num k">{inr(e.a)}</td>
              {k === 'ex' && <><td className="k hm">{e.type || 'Not set'}</td>{!one && <td className="cd hm">{e.card ? <><Bank card={e.card} type={e.type} />{e.card}</> : 'Not set'}</td>}<td className="k hm"><Feeling e={e.emo!} /></td></>}
              <td className="hm">{e.tag && <span className="tag">{e.tag}</span>}</td>{k === 'inc' && <td className="muted hm">{e.note && <Note text={e.note} />}</td>}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/** Search, filters, sorting and pages for one kind of entry. Rendered with a key per month, so filters start over. With a card, it shows that card's whole year. */
export function EntryTable({ k, card }: { k: Kind; card?: string }) {
  const { book, y, m, d } = useView(), one = card !== undefined
  const data = useMemo(() => one ? pick(book, k, 0).filter((e) => e.card === card) : pick(book, k, m, d), [book, k, m, d, one, card])
  const [filters, setFilters] = useState<ColumnFiltersState>([])
  const [sorting, setSorting] = useState<SortingState>([{ id: 'day', desc: true }])
  const [pagination, setPagination] = useState<PaginationState>(() => ({ pageIndex: 0, pageSize: SIZES.find((s) => s === Number(localStorage.getItem('rows'))) ?? (one ? 20 : 100) }))
  const table = useTable({
    features, columns, data, getRowId: (e) => e.id, autoResetPageIndex: false,
    state: { columnFilters: filters, sorting, pagination },
    onColumnFiltersChange: setFilters, onSortingChange: setSorting, onPaginationChange: setPagination,
  })
  const all = table.getFilteredRowModel().rows.map((r) => r.original)
  const { pageSize } = pagination, pages = Math.max(1, Math.ceil(all.length / pageSize)), page = Math.min(pagination.pageIndex, pages - 1), from = page * pageSize
  // Deleting the last row of the last page steps back one page.
  useEffect(() => { if (page !== pagination.pageIndex) setPagination((p) => ({ ...p, pageIndex: page })) }, [page, pagination.pageIndex])

  const list = useRef<HTMLDivElement>(null)
  const turn = (to: Partial<PaginationState>) => {
    setPagination((p) => ({ ...p, ...to }))
    requestAnimationFrame(() => {
      if (!list.current) return
      scrollTo(0, list.current.getBoundingClientRect().top + scrollY - 96)
      list.current.focus({ preventScroll: true })
    })
  }
  const value = (id: string) => (filters.find((f) => f.id === id)?.value as string) ?? ''
  const filter = (id: string, v: string) => {
    setFilters((f) => [...f.filter((x) => x.id !== id), ...(v ? [{ id, value: v }] : [])])
    setPagination((p) => ({ ...p, pageIndex: 0 }))
  }
  const used = (f: (e: Entry) => string | undefined) => [...new Set(data.map(f))].filter((x): x is string => !!x).sort()
  const logo = useLogo(), typeOf = (card: string) => data.find((e) => e.card === card)?.type
  const choose = (id: string, label: string, first: string, options: readonly string[]) => (
    <select className="field" aria-label={label} data-b={id === 'card' && value(id) ? logo(value(id), typeOf(value(id))) : undefined} value={value(id)} onChange={(e) => filter(id, e.target.value)}><option value="">{first}</option>{id === 'card' ? <CardOptions of={options} type={typeOf} /> : <Options of={options} />}</select>
  )
  const search = k === 'ex' ? 'Search names' : 'Search sources and notes'

  return (
    <div className="withrail">
      <section className="panel">
        <div className={one ? 'filters f3' : 'filters'}>
          <input className="field" type="search" placeholder={search} aria-label={search} value={value('q')} onChange={(e) => filter('q', e.target.value)} />
          {one ? choose('month', 'Month', 'All 12 months', MONTHS) : k === 'ex' && <>{choose('type', 'Payment type', 'All types', TYPES)}{choose('card', 'Card', 'All cards', used((e) => e.card))}</>}
          {k === 'ex' && <>{choose('emo', 'Emotion', 'All emotions', EMOTIONS)}</>}
          {choose('tag', 'Tag', 'All tags', used((e) => e.tag))}
        </div>
        <div id="list" ref={list} tabIndex={-1}>
          {!data.length ? (one ? <div className="empty"><p className="muted">No entries with {card || 'this card'} in {y}.</p></div> : <Empty k={k} />)
            : !all.length ? <div className="empty"><p className="muted">Nothing matches these filters.</p><button className="btn" onClick={() => setFilters([])}>Clear filters</button></div>
            : <>
              <p className="muted total"><b className="num">{inr(sum(all))}</b> across {count(all.length)}</p>
              <Rows rows={table.getRowModel().rows.map((r) => r.original)} k={k} one={one} sort={sorting[0]?.id} onSort={(id) => { setSorting([{ id, desc: true }]); setPagination((p) => ({ ...p, pageIndex: 0 })) }} />
              {all.length > SIZES[0] && (
                <nav className="pages" aria-label="Pages">
                  <p className="muted num">{from + 1} to {Math.min(from + pageSize, all.length)} of {all.length}</p>
                  <label className="per"><span>Rows per page</span>
                    <select className="field" value={pageSize} onChange={(e) => {
                      const size = Number(e.target.value)
                      localStorage.setItem('rows', String(size))
                      turn({ pageSize: size, pageIndex: Math.floor(from / size) })
                    }}><Options of={SIZES.map(String)} /></select></label>
                  {pages > 1 && (
                    <div>
                      <button className="btn" disabled={page === 0} onClick={() => turn({ pageIndex: page - 1 })}>Previous</button>
                      <span className="nums">{pageNumbers(page + 1, pages).map((n, i) => n
                        ? <button className="btn" key={i} aria-label={`Page ${n}`} aria-current={n === page + 1 ? 'page' : undefined} onClick={() => turn({ pageIndex: n - 1 })}>{n}</button>
                        : <span className="dots" key={i}>…</span>)}</span>
                      <button className="btn" disabled={page === pages - 1} onClick={() => turn({ pageIndex: page + 1 })}>Next</button>
                    </div>
                  )}
                </nav>
              )}
            </>}
        </div>
      </section>
      <div id="rail">
        {one && data.length > 0 && <Panel title="Month by month"><Bars rows={MONTHS.map((n, i) => { const v = data.filter((e) => e.m === i + 1); return { k: n, v, t: sum(v) } })} /></Panel>}
        {all.length > 0 && (k === 'inc'
          ? <Panel title="Who it came from"><Bars rows={group(all, (e) => e.tag)} color="income" /></Panel>
          : <>{!one && <Panel title="How you paid"><Bars cards rows={group(all, (e) => e.card)} /></Panel>}<Panel title="Who it was for"><Bars rows={group(all, (e) => e.tag)} /></Panel></>)}
      </div>
    </div>
  )
}
