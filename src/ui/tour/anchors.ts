import type { View } from '@/store'

// The elements a tour stop can point at.
//
// A stop names its anchor and the runner finds it with querySelector, rather than the
// anchor handing a ref upwards. Every one of these lives inside a view that arrives
// lazily, several are many levels down, and one of them is inside a popover that is
// rendered out of a portal; a registry would mean a context subscription or a prop
// threaded through each of those, where an attribute is a one-token change that still
// does not compile if it is misspelled.
export type Anchor =
  // The shell, which is on screen whatever tab is showing.
  | 'class-picker'
  | 'tab-strip'
  | 'settings-button'
  | 'top-bar-save'
  // One button in the strip each, so a stop can point at the tab it is about rather than
  // at every tab at once.
  | 'tab-grid'
  | 'tab-benchmarks'
  | 'tab-behaviors'
  | 'tab-contacts'
  | 'tab-trends'
  | 'tab-reportCards'
  | 'tab-setup'
  // Grades, the spreadsheet.
  | 'grades-layout-switch'
  | 'grid-filters'
  | 'grid-display'
  | 'grid-add-assignment'
  | 'grid-body'
  | 'grid-header-row'
  | 'grid-student-column'
  | 'grid-grade-column'
  | 'grid-class-average'
  // Grades, the assignment list beside it.
  | 'assignment-search'
  | 'assignment-rows'
  // Benchmarks, the grid and the list beside it, which read the way Grades does.
  | 'benchmarks-grid'
  | 'benchmark-band-key'
  | 'benchmarks-layout-switch'
  | 'benchmark-picker'
  | 'benchmark-add'
  | 'benchmark-sitting'
  | 'benchmark-rows'
  // Report cards. The picker at the head of the panel chooses a report, which is its own
  // thing with its own dates, rather than a grading period as it once did.
  | 'report-card-report'
  | 'report-card-students'
  | 'report-card-actions'
  | 'report-card-body'
  // Trends.
  | 'trends-mode'
  | 'trends-source'
  | 'trends-picks'
  | 'trends-standards'
  | 'trends-chart'
  | 'trends-table'
  // Setup, one for each row of the rail.
  | 'setup-rail'
  | 'setup-class'
  | 'setup-students'
  | 'setup-subjects'
  | 'setup-standards'
  | 'setup-categories'
  | 'setup-behaviors'
  | 'setup-contacts'
  | 'setup-calendar'
  | 'setup-grading'
  // Settings.
  | 'settings-copies'
  | 'settings-backups'
  | 'settings-restore'
  | 'settings-tour'
  // Behaviors.
  | 'behaviors-grid'
  | 'behaviors-layout-switch'
  | 'behaviors-record'
  | 'behaviors-key'
  // Contacts.
  | 'contacts-grid'
  | 'contacts-layout-switch'
  | 'contacts-record'

  // Calendar.
  | 'tab-calendar'
  | 'calendar-span-switch'
  | 'calendar-mode-switch'
  | 'calendar-week'
  | 'calendar-here-track'
  | 'calendar-out-rail'
  | 'calendar-add'
  | 'calendar-other-classes'
  | 'calendar-mark-day'
  | 'calendar-hours'
  | 'calendar-behaviors'

  // Lists.
  | 'tab-lists'
  | 'lists-grid'
  | 'lists-add'
  | 'lists-groups'
  | 'lists-panel'
  | 'setup-lists'

// Which button in the strip belongs to which tab.
//
// Exhaustive over View rather than a name built from one, so a tab added later does not
// compile until it says which button is its. The two views that are not tabs say so with
// null is for the one view that is reached from neither: adding a class, which is opened
// from the class picker.
export const tabAnchors: Record<View, Anchor | null> = {
  grid: 'tab-grid',
  benchmarks: 'tab-benchmarks',
  behaviors: 'tab-behaviors',
  contacts: 'tab-contacts',
  calendar: 'tab-calendar',
  lists: 'tab-lists',
  trends: 'tab-trends',
  reportCards: 'tab-reportCards',
  setup: 'tab-setup',
  // Not in the strip, but it has a button of its own in the same bar, which is what a
  // stop opening Settings should point at.
  settings: 'settings-button',
  newClass: null,
}

const ATTRIBUTE = 'data-tour'

// Spread onto the element a stop points at: <nav {...anchor('tab-strip')}>.
//
// Returns the attribute rather than a className so it carries no styling of its own and
// cannot be swallowed by a class merge.
export function anchor(a: Anchor): { [ATTRIBUTE]: Anchor } {
  return { [ATTRIBUTE]: a }
}

// Every element carrying one of these names, which is empty while the view holding them
// is still arriving.
//
// All of them rather than the first, so that a name can be put on each of a row of
// controls and the stop spotlights the row. That is why the filters need no wrapper
// element: a wrapper would change how the toolbar wraps on a narrow window, where four
// attributes and a union of their rectangles change nothing.
export function findAnchors(a: Anchor | readonly Anchor[], root: ParentNode = document): Element[] {
  const names = typeof a === 'string' ? [a] : a
  return names.flatMap((name) => [...root.querySelectorAll(`[${ATTRIBUTE}="${name}"]`)])
}

// Which shell a stop is pointing into.
//
// Two of them can be on screen at once: the teacher's own, and the sample class covering
// it. Both carry every anchor, so searching the whole document found each name twice --
// and in document order the teacher's hidden one came first. The ring was drawn around
// the union of the pair, which is a box tall enough to span two shells, and the scroll
// brought the hidden copy into view while the sample class stayed exactly where it was.
//
// The sample class covers the screen for the whole of a tour that opens one, so while it
// is there it is the only shell a stop can mean.
//
// Asked at the moment of looking rather than captured, because the sandbox mounts
// alongside the tour rather than before it.
export function anchorRoot(): ParentNode {
  return sandboxRoot() ?? document
}

// The sample class's shell, when one is covering the screen.
//
// One owner for the marker sandbox.tsx writes, because three unrelated files were asking
// the document for it: this, and both keyboard hooks deciding which shell the keyboard
// belongs to.
export function sandboxRoot(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-sandbox]')
}
