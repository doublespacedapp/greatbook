import type { CalendarSpan, Layout, SetupPanel, UiPrefs, View } from '@/store'

// Which way of looking at itself a tab is showing, for the tabs that have more than one.
//
// A stop names the tab its anchor is on, and for five tabs that is not enough. Grades,
// Benchmarks, Behaviors and Contacts each have a spreadsheet and a list, each remembers
// which it was left in, and a stop pointing at the spreadsheet has nothing to point at for
// a teacher who left the tab on the list. Schedule has three: a day, a week and a month.
// So a stop names the way as well and the runner puts the tab into it, the same way it puts
// the shell onto the tab.
//
// Read and written as a plain string rather than as Layout, because the two tabs' answers
// are different types -- 'grid' | 'list' against 'day' | 'week' | 'month' -- and a union of
// both would let a stop ask Grades for a month. Each entry keeps its own type at the edge
// and narrows what it is given, so a stop naming a way the tab does not have is ignored
// rather than written; tests/ui/tour-steps.test.ts is what catches one.
//
// Exhaustive over View, so a tab added later does not compile until it says how many ways
// there are of looking at it. null is the answer for the tabs with only one.

export type WayOfLooking = Layout | CalendarSpan | SetupPanel

type WayPref = {
  read: (p: UiPrefs) => WayOfLooking
  write: (p: UiPrefs, way: WayOfLooking) => void
}

const isLayout = (way: WayOfLooking): way is Layout => way === 'grid' || way === 'list'

const isSpan = (way: WayOfLooking): way is CalendarSpan =>
  way === 'day' || way === 'week' || way === 'month'

const setupPanels: readonly SetupPanel[] = [
  'class',
  'students',
  'subjects',
  'grading',
  'categories',
  'standards',
  'behaviors',
  'contacts',
  'calendar',
  'lists',
]

const isSetupPanel = (way: WayOfLooking): way is SetupPanel =>
  (setupPanels as readonly string[]).includes(way)

// The four tabs that are a spreadsheet or a list, said once rather than four times.
const layoutPref = (
  read: (p: UiPrefs) => Layout,
  write: (p: UiPrefs, layout: Layout) => void,
): WayPref => ({
  read,
  write: (p, way) => {
    if (isLayout(way)) write(p, way)
  },
})

const wayOf: Record<View, WayPref | null> = {
  grid: layoutPref(
    (p) => p.gradesLayout,
    (p, l) => {
      p.setGradesLayout(l)
    },
  ),
  benchmarks: layoutPref(
    (p) => p.benchmarksLayout,
    (p, l) => {
      p.setBenchmarksLayout(l)
    },
  ),
  behaviors: layoutPref(
    (p) => p.behaviorsLayout,
    (p, l) => {
      p.setBehaviorsLayout(l)
    },
  ),
  contacts: layoutPref(
    (p) => p.contactsLayout,
    (p, l) => {
      p.setContactsLayout(l)
    },
  ),
  calendar: {
    read: (p) => p.calendarSpan,
    write: (p, way) => {
      if (isSpan(way)) p.setCalendarSpan(way)
    },
  },
  // A plain Layout, unlike the calendar beside it: the grid and the grouped view are two
  // shapes of one thing, which is what Layout means everywhere else.
  lists: layoutPref(
    (p) => p.listsLayout,
    (p, l) => {
      p.setListsLayout(l)
    },
  ),
  trends: null,
  reportCards: null,
  // Setup's way of looking at itself is which rail row is open, which is the same kind
  // of thing as the spreadsheet-or-list above: the rail remembers the row it was left on,
  // so naming the tab is not enough for a stop about what is on one of them.
  setup: {
    read: (p) => p.setupPanel,
    write: (p, way) => {
      if (isSetupPanel(way)) {
        p.setSetupPanel(way)
      }
    },
  },
  settings: null,
  newClass: null,
}

// The tabs that have more than one way of being looked at, which is what a tour has to put
// back when it ends.
export const layoutViews: readonly View[] = (Object.keys(wayOf) as View[]).filter(
  (v) => wayOf[v] !== null,
)

export function readLayout(prefs: UiPrefs, view: View): WayOfLooking | undefined {
  return wayOf[view]?.read(prefs)
}

// Writes nothing for a tab that has only one way of being looked at, and nothing for a way
// the tab does not have, so a stop naming one is harmless rather than a crash. The step
// lists are checked for both in the tests.
export function writeLayout(prefs: UiPrefs, view: View, way: WayOfLooking): void {
  wayOf[view]?.write(prefs, way)
}
