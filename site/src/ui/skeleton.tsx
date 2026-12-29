import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import type { Kind } from '../lib/types'
import { Feelings, Legend, Panel } from './bits'
import { Head } from './Head'

/** Grey shapes in the place of what is still being read. They sit in the same boxes as the real thing, so little moves when it arrives. */
type Size = 'xs' | 's' | 'm' | 'l' | 'xl'
const Bone = ({ w = 'm' }: { w?: Size }) => <span className={'sk ' + w} />
const times = (n: number, f: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => f(i))
const SIZES: Size[] = ['m', 'l', 's', 'm', 'xl', 's', 'l']
const some = (i: number) => SIZES[i % SIZES.length]

/** Hidden from screen readers, which hear Loading instead. */
export const Bones = ({ children }: { children: ReactNode }) => <><span className="sr">Loading</span><div className="sks" aria-hidden="true">{children}</div></>

/** Rows of a list. notes is how many small lines are under the name. */
function Row({ i = 0, notes = 1, mark, amount, tap }: { i?: number; notes?: number; mark?: boolean; amount?: boolean; tap?: boolean }) {
  return <div className={tap ? 'li tap' : 'li'}>{mark && <span className="sk box" />}<div><Bone w={some(i)} />{times(notes, (k) => <small key={k}><Bone w={some(i + k + 3)} /></small>)}</div>{amount && <Bone w="xs" />}</div>
}
const List = ({ n, ...row }: { n: number; notes?: number; mark?: boolean; amount?: boolean; tap?: boolean }) => times(n, (i) => <Row key={i} i={i} {...row} />)
export const RowBones = (p: { n: number; notes?: number; mark?: boolean; tap?: boolean }) => <Bones><List {...p} /></Bones>

/** Fields of a form. */
export const FormBones = () => <Bones>{times(2, (i) => <div key={i}><span className="lab"><Bone w="s" /></span><span className="sk field" /></div>)}</Bones>

const Bars = ({ n }: { n: number }) => <div className="bars">{times(n, (i) => <div className="bar" key={i}><span><Bone w={some(i)} /></span><span><Bone w="xs" /></span><i><b className={'sk line ' + some(i)} /></i></div>)}</div>
const Chart = ({ n }: { n: number }) => <div className={n > 12 ? 'months skm many' : 'months skm'}>{times(n, (i) => <i className="sk" key={i} />)}</div>
const Note = () => <p><Bone w="xl" /></p>
const Strip = () => <section className="panel budget none"><div><h2><Bone w="l" /></h2><p><Bone w="xl" /></p></div><span className="sk pill" /></section>
export const StripBones = () => <Bones><Strip /></Bones>

function Table({ n, k }: { n: number; k: Kind }) {
  const rest = k === 'ex' ? 6 : 4
  return (
    <table className="ent">
      <thead><tr>{times(rest + 1, (i) => <th key={i}><Bone w="xs" /></th>)}</tr></thead>
      <tbody>{times(n, (i) => <tr key={i}><td><Bone w={some(i)} /><span className="sub"><Bone w="l" />{k === 'ex' && <><br /><Bone w="m" /></>}</span></td><td className="hm"><Bone w="xs" /></td><td className="r"><Bone w="xs" /></td>{times(rest - 2, (c) => <td className="hm" key={c}><Bone w={some(i + c) === 'xl' ? 's' : 'xs'} /></td>)}</tr>)}</tbody>
    </table>
  )
}

function Dashboard({ month }: { month: boolean }) {
  return (
    <>
      <dl className="figs">{['Balance', 'Income', 'Spent'].map((t) => <div key={t}><dt>{t}</dt><dd><Bone w="s" /></dd></div>)}</dl>
      <Strip />
      {month && <section className="panel budget"><div className="ph"><h2><Bone w="m" /></h2><span className="sk pill" /></div><div className="track" /><div className="bl"><p><Bone w="l" /></p><p><Bone w="m" /></p></div></section>}
      <div className="dash">
        <div className="cb">
          <Panel title="How each expense felt" className={month ? 'o1' : 'o1 year'} side={<Feelings />}><Chart n={month ? 31 : 12} /></Panel>
          <div className="two o3"><Panel title="Income and spending" side={<Legend />}><Chart n={12} /></Panel><Panel title="How you paid" side={<span className="sk pill" />}><Bars n={6} /></Panel></div>
        </div>
        <div className="ca">
          <Panel title="Day by day" className="o2" id="daily" side={month && <Legend />}>
            {month ? <><div className="dsort"><span className="sk pill" /></div><div className="dayg"><div><Chart n={31} /></div><div className="dayd"><div className="dayh"><Bone w="s" /></div><dl className="dayf"><div><dt>Income</dt><dd><Bone w="s" /></dd></div><div><dt>Spent</dt><dd><Bone w="s" /></dd></div></dl><p className="lab">Spent by card</p><Bars n={3} /></div></div></> : <Note />}
          </Panel>
          <Panel title="Latest expenses" className="o4 latest"><Table n={7} k="ex" /></Panel>
          <Panel title="Latest income" className="o4"><Table n={4} k="inc" /></Panel>
        </div>
      </div>
    </>
  )
}

function Entries({ k, card }: { k: Kind; card?: boolean }) {
  return (
    <div className="withrail">
      <section className="panel">
        <div className={card ? 'skf f3' : 'skf'}>{times(k === 'inc' ? 2 : card ? 4 : 5, (i) => <span className="sk field" key={i} />)}</div>
        <p className="total"><Bone w="l" /></p>
        <Table n={12} k={k} />
      </section>
      <div id="rail">{k === 'inc' ? <Panel title="Who it came from"><Bars n={5} /></Panel> : <><Panel title={card ? 'Month by month' : 'How you paid'}><Bars n={card ? 12 : 6} /></Panel><Panel title="Who it was for"><Bars n={6} /></Panel></>}</div>
    </div>
  )
}

const Emotions = () => (
  <div className="emos">
    <Panel title="Share of your spending" side={<Feelings />}><p className="small muted cap">By amount</p><div className="sk split" /><p className="small muted cap">By number of expenses</p><div className="sk split" /></Panel>
    <div className="three">{times(3, (i) => <section className="panel" key={i}><h2><Bone w="s" /></h2><p className="big"><Bone w="s" /></p><p className="skgap"><Bone w="l" /></p><Bars n={6} /></section>)}</div>
    <Panel title="Mix of feelings each month" className="gap">{times(12, (i) => <div className="mrow" key={i}><span className="small"><Bone w="xs" /></span><div className="sk split" /></div>)}</Panel>
  </div>
)

const Tags = () => (
  <div className="tagp">
    <Panel title="People" side={<Legend income="Received from them" spent="Spent on them" />}>{times(5, (i) => <div className="person" key={i}><b><Bone w="s" /></b><Bars n={2} /></div>)}</Panel>
    <div className="two"><Panel title="Other spending tags"><Bars n={8} /></Panel><Panel title="Other income tags"><Bars n={5} /></Panel></div>
  </div>
)

const GROUPS: [string, number, boolean?][] = [['Fake data', 1], ['Sections', 4], ['My keys', 2], ['Automatic sign-out', 1], ['Cards', 16, true], ['Bank logos', 9, true], ['Coding agents', 1], ['Statement reading', 1], ['Activity', 1], ['Tags', 4], ['Years', 2]]
const Settings = () => (
  <div className="sets">{GROUPS.map(([title, n, mark]) => <section className="set" key={title}><div><h2>{title}</h2><p className="small"><Bone w="xl" /></p></div><div className="panel"><List n={n} mark={mark} tap /></div></section>)}</div>
)

const Activity = () => (
  <div className="acts"><Panel title="Changes"><List n={9} amount /></Panel><div><Panel title="Recently deleted"><List n={3} /></Panel><Panel title="Agent requests" className="gap"><List n={3} amount /></Panel></div></div>
)

const Collect = () => <div className="acts"><div><Panel title="Collect now" side={<Bone w="xs" />}><List n={3} notes={2} amount /></Panel><Panel title="Next month and later" side={<Bone w="xs" />}><List n={2} notes={2} amount /></Panel></div><Panel title="Received"><List n={4} notes={2} amount /></Panel></div>
export const CollectBones = () => <Bones><Collect /></Bones>

const Answer = ({ n, notes }: { n: number; notes?: number }) => <section className="panel"><p><Bone w="l" /></p><p className="answer"><Bone w="s" /></p><div className="sumup"><List n={n} notes={notes} amount tap /></div></section>

const Forecast = () => (
  <div className="cast"><div className="lanes trio">
    <div><Answer n={4} notes={0} /><Panel className="late" title="Month by month"><List n={4} amount tap /></Panel></div>
    <div><Panel title="Cards to pay"><List n={5} notes={2} mark amount tap /></Panel></div>
    <div className="last"><Panel title="Credit limits"><div className="limits"><List n={6} notes={2} mark amount tap /></div></Panel></div>
  </div></div>
)
export const ForecastBones = () => <Bones><Forecast /></Bones>

const Recurring = () => (
  <div className="cast"><div className="lanes duo">
    <div><Answer n={6} /><Panel className="late" title="Month by month"><List n={12} amount tap /></Panel></div>
    <div><Panel title="What you pay" side={<Bone w="s" />}><List n={3} amount /></Panel><Panel title="Tags" side={<Bone w="s" />}><List n={3} amount tap /></Panel><Panel title="All recurring payments"><List n={4} notes={2} amount tap /></Panel></div>
  </div></div>
)
export const RecurringBones = () => <Bones><Recurring /></Bones>

const Check = () => <div className="cast"><div className="lanes duo"><div><Answer n={4} /></div><div><Panel title="Not in your sheet" side={<Bone w="xs" />}><List n={4} amount /></Panel><Panel title="Not on the statement" side={<Bone w="xs" />}><List n={3} amount tap /></Panel></div></div></div>
/** One statement, compared with the expenses. */
export const CheckBones = () => <Bones><Check /></Bones>
const Saved = () => <Panel title="Saved statements"><List n={3} mark amount tap /></Panel>
export const SavedBones = () => <Bones><Saved /></Bones>
const Choose = ({ saved }: { saved?: boolean }) => <div className={saved ? 'cast lanes duo' : 'cast'}><section className="panel drop"><h2><Bone w="l" /></h2><p><Bone w="xl" /></p><span className="sk pill" /></section>{saved && <Saved />}</div>

/** What is on each page. month is false while the whole year is chosen. */
export function BodyBones({ path, month, one }: { path: string; month: boolean; one?: boolean }) {
  const body = () => {
    switch (path) {
      case '/': return <Dashboard month={month} />
      case '/expenses': return <Entries k="ex" />
      case '/income': return <Entries k="inc" />
      case '/card': return <Entries k="ex" card />
      case '/emotions': return <Emotions />
      case '/tags': return <Tags />
      case '/settings': return <Settings />
      case '/activity': return <Activity />
      case '/collect': return <Collect />
      case '/forecast': return <Forecast />
      case '/emi': return <Recurring />
      case '/emi-pdf': return <Choose />
      case '/recurring': return <Recurring />
      case '/statement': return one ? <Check /> : <Choose saved />
    }
    return <section className="panel"><List n={4} /></section>
  }
  return <Bones>{body()}</Bones>
}

export const TITLES: Record<string, string> = { '/': 'Dashboard', '/expenses': 'Expenses', '/income': 'Income', '/card': 'Card', '/emotions': 'Emotions', '/tags': 'Tags', '/settings': 'Settings', '/activity': 'Activity', '/collect': 'Collect', '/forecast': 'Card forecast', '/recurring': 'Recurring', '/emi': 'EMI', '/emi-pdf': 'Read an EMI PDF', '/statement': 'Check a statement' }
/** Pages with the year, month and day menus. */
export const YEARLY = new Set(['/', '/expenses', '/income', '/emotions', '/tags'])

/** A whole page while its year is read. The title and the year, month and day menus are real, so another one can be chosen at once. */
export function PageBones({ path, month, card, one }: { path: string; month: boolean; card?: string; one?: boolean }) {
  const action = path === '/' || path === '/expenses' || path === '/income' ? <span className="again sk" />
    : path === '/collect' || path === '/recurring' ? <button className="btn primary add" disabled>Add</button>
    : path === '/emi' ? <><Link className="btn" to="/emi-pdf" aria-label="PDF: read an EMI from a PDF">PDF</Link><button className="btn primary add" disabled>Add</button></>
    : path === '/emi-pdf' ? <Link className="btn" to="/emi">All EMIs</Link>
    : path === '/forecast' ? <Link className="btn primary" to="/statement" aria-label="PDF: check a card statement">PDF</Link>
    : path === '/statement' ? <Link className="btn" to={one ? '/statement' : '/forecast'}>{one ? 'All statements' : 'Card forecast'}</Link>
    : path === '/card' ? <button className="btn" disabled>Edit card</button> : undefined
  return (
    <>
      <Head title={(path === '/card' && card) || TITLES[path] || 'Financial Tracker'} add={path === '/income' ? 'inc' : 'ex'} period={path === '/card' ? 'year' : YEARLY.has(path)} mark={path === '/card' && <span className="bk sk" />} action={action} />
      {(path === '/card' || path === '/activity') && <p className="muted back"><Link className="link" to="/settings">Back to Settings</Link></p>}
      {path === '/collect' && <p className="muted back">Tick someone when they pay you. The money is added to this month's income.</p>}
      <BodyBones path={path} month={month} one={one} />
    </>
  )
}
