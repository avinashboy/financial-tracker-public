/* Parts of the website that can be hidden in Settings. What is hidden is kept in this browser, like the light or dark mode. */

export const SECTIONS = [
  { id: 'forecast', label: 'Card forecast', to: '/forecast', note: 'Card bills to come, credit limits and statements' },
  { id: 'recurring', label: 'Recurring', to: '/recurring', note: 'Subscriptions, bills and insurance' },
  { id: 'emi', label: 'EMI', to: '/emi', note: 'Loans and what you pay in instalments' },
  { id: 'collect', label: 'Collect', to: '/collect', note: 'Money that others owe you' },
] as const
export type Section = (typeof SECTIONS)[number]['id']

/** The section a page belongs to. */
export const sectionOf = (path: string) => SECTIONS.find((s) => s.to === path || (s.id === 'emi' && path === '/emi-pdf') || (s.id === 'forecast' && path === '/statement'))

/** It is also on the html element, where the style sheet hides the menu's links before the app has started. */
export const readHidden = () => new Set(SECTIONS.map((s) => s.id).filter((id) => (localStorage.getItem('hidden') ?? '').split(' ').includes(id)))
export function writeHidden(hidden: ReadonlySet<Section>) {
  const l = [...hidden].join(' ')
  if (l) localStorage.setItem('hidden', l)
  else localStorage.removeItem('hidden')
  document.documentElement.dataset.hidden = l
}
