const PATHS = {
  dash: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  ex: '<path d="M12 4v15M6 13l6 6 6-6"/>',
  inc: '<path d="M12 20V5M6 11l6-6 6 6"/>',
  emo: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14c1.8 2.4 5.2 2.4 7 0M9 9.5v.1M15 9.5v.1"/>',
  tag: '<path d="M4 12V4h8l8.500 8.500-8 8z"/><path d="M8.300 8.300v.1"/>',
  col: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 12.300l2.800 2.800L16 9.500"/>',
  next: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8.500 3v4M15.500 3v4M12 12.500v4.500M10 15.200l2 2 2-2"/>',
  again: '<path d="M19.500 12a7.500 7.500 0 0 1-13.200 4.900M4.500 12a7.500 7.500 0 0 1 13.200-4.900M18 3.500v4h-4M6 20.500v-4h4"/>',
  emi: '<path d="M6 18L18 6"/><circle cx="7.500" cy="7.500" r="3"/><circle cx="16.500" cy="16.500" r="3"/>',
  sync: '<path d="M19.500 12a7.500 7.500 0 1 1-2.200-5.300L19.500 9M19.500 4v5h-5"/>',
  set: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  theme: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
  out: '<path d="M14 4h5v16h-5M4 12h10M10 8l4 4-4 4"/>',
  side: '<rect x="3.500" y="4.500" width="17" height="15" rx="3"/><path d="M9.500 4.500v15"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  l: '<path d="M14 6l-6 6 6 6"/>',
  r: '<path d="M10 6l6 6-6 6"/>',
  rev: '<path d="M5 14v-3a4 4 0 0 1 4-4h9M14.500 3.500L18 7l-3.500 3.500M19 10v3a4 4 0 0 1-4 4H6M9.500 20.500L6 17l3.500-3.500"/>',
  minus: '<path d="M5 12h14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
}
export type IconName = keyof typeof PATHS

/** The drawings above are fixed text from this file, never outside data. */
export const Icon = ({ n }: { n: IconName }) => <svg className="i" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: PATHS[n] }} />
