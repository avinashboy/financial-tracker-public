import { createContext, useContext } from 'react'
import type { Book, Entry, Kind, ListKind } from '../lib/types'
import type { Section } from './sections'

export interface View {
  /** m is 0 for the whole year, and d is 0 for the whole month. */
  book: Book; y: number; m: number; d: number
  /** A new month shows all its days, unless a day is given too. */
  go: (to: { y?: number; m?: number; d?: number }) => void
  toast: (m: string, undo?: () => void) => void
  add: (k: Kind) => void
  edit: (e: Entry) => void
  budget: () => void
  item: (kind: ListKind, name: string) => void
  key: (id: string) => void
  /** Opens any other form in the dialog. */
  open: (body: (close: () => void) => import('react').ReactNode) => void
  save: (j: import('./data').Job) => void
  /** Short note shown beside the title, such as Saving. */
  status: string
  /** The year is still being read, so book is empty and only grey shapes are shown. */
  loading?: boolean
  theme: 'light' | 'dark'; flip: () => void
  /** The sidebar on screens wider than a phone. */
  side: boolean; toggleSide: () => void
  /** The sections turned off in Settings. */
  hidden: ReadonlySet<Section>; setHidden: (id: Section, on: boolean) => void
  signOut: () => void
  /** Minutes without activity before signing out, once known. */
  idle: { minutes: number | null; change: (minutes: number) => Promise<void> }
}
export const ViewContext = createContext<View | null>(null)
export const useView = () => useContext(ViewContext)!
