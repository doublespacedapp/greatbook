import { type ComponentType, lazy } from 'react'

import { shell } from '@/copy'
import type { Section, TabKey } from '@/domain/schema'
import { shownTabs } from '@/domain/tabs'
import type { View } from '@/store'

import { GradesView } from '../grid/grades-view'

// Every view the shell can show, said once.
//
// It used to be said twice: a list of tabs with their labels in top-bar.tsx, and a list of
// view names with a chain of fallbacks in shell.tsx. Two optional tabs made that
// survivable and a third made it a trap, because the two lists disagreeing has a silent
// failure -- a tab that appears in the bar and drops the teacher back on Grades when they
// click it. One list cannot disagree with itself.

export type ViewSpec = {
  key: View
  // Absent for the views that are reachable without being tabs. Settings is reached from
  // its own button, because it is about the app rather than about a class; adding a class
  // is reached from the class picker.
  label?: string
  component: ComponentType
}

// Grades is the home screen and loads with the app; the rest arrive when first opened so
// the first paint stays small.
const NewClass = lazy(() => import('../first-run/first-run').then((m) => ({ default: m.AddClass })))
const BenchmarksView = lazy(() =>
  import('../benchmarks/benchmarks-view').then((m) => ({ default: m.BenchmarksView })),
)
const ReportCardView = lazy(() =>
  import('../report-card/report-card-view').then((m) => ({ default: m.ReportCardView })),
)
const BehaviorsView = lazy(() =>
  import('../behaviors/behaviors-view').then((m) => ({ default: m.BehaviorsView })),
)
const ContactsView = lazy(() =>
  import('../contacts/contacts-view').then((m) => ({ default: m.ContactsView })),
)
const CalendarView = lazy(() =>
  import('../calendar/calendar-view').then((m) => ({ default: m.CalendarView })),
)
const ListsView = lazy(() => import('../lists/lists-view').then((m) => ({ default: m.ListsView })))
const TrendsView = lazy(() =>
  import('../trends/trends-view').then((m) => ({ default: m.TrendsView })),
)
const SetupView = lazy(() => import('../setup/setup-view').then((m) => ({ default: m.SetupView })))
const SettingsView = lazy(() =>
  import('../settings/settings-view').then((m) => ({ default: m.SettingsView })),
)

// Every tab, by name. A Record rather than a list, because the list is no longer here to
// be kept in order: which tabs a class draws and the order it draws them in are the
// class's, and live on the class. What is left is what each tab is called and what it
// renders, and saying that as a Record means a tab added to TabKey will not compile until
// it has both.
//
// Why each tab is where it is, and which come first, is argued in schema/tabs.ts, where
// the order a class starts with now lives.
const tabSpecs: Record<TabKey, ViewSpec> = {
  setup: { key: 'setup', label: shell.topBar.tabs.setup, component: SetupView },
  grid: { key: 'grid', label: shell.topBar.tabs.grades, component: GradesView },
  benchmarks: { key: 'benchmarks', label: shell.topBar.tabs.benchmarks, component: BenchmarksView },
  behaviors: { key: 'behaviors', label: shell.topBar.tabs.behaviors, component: BehaviorsView },
  contacts: { key: 'contacts', label: shell.topBar.tabs.contacts, component: ContactsView },
  calendar: { key: 'calendar', label: shell.topBar.tabs.calendar, component: CalendarView },
  lists: { key: 'lists', label: shell.topBar.tabs.lists, component: ListsView },
  trends: { key: 'trends', label: shell.topBar.tabs.trends, component: TrendsView },
  reportCards: { key: 'reportCards', label: shell.topBar.tabs.reports, component: ReportCardView },
}

// The two that are not tabs: reached from their own buttons, never in the bar, and so
// never arranged or switched off.
const offBar: Record<'settings' | 'newClass', ViewSpec> = {
  settings: { key: 'settings', component: SettingsView },
  newClass: { key: 'newClass', component: NewClass },
}

const specs: Record<View, ViewSpec> = { ...tabSpecs, ...offBar }

// What a tab is called. The one place the bar, the list in Setup and the tour all take
// the word from, so none of them can call a tab something the others do not.
export function labelFor(tab: TabKey): string {
  return tabSpecs[tab].label ?? ''
}

// What a tab renders, for the shell, which keeps the tabs a teacher has been on and so
// draws more than the one viewFor answers with.
export function specFor(tab: TabKey): ViewSpec {
  return tabSpecs[tab]
}

// Which tab a view is, or undefined for the two that are not tabs.
export function tabOf(spec: ViewSpec): TabKey | undefined {
  return spec.label === undefined ? undefined : (spec.key as TabKey)
}

// The tabs to draw in the bar, in the order this class draws them.
export function tabsFor(section: Section | undefined): ViewSpec[] {
  return shownTabs(section).map((tab) => tabSpecs[tab])
}

// Which view is actually shown, rather than which one was last chosen.
//
// A tab the class is not showing falls back. Worked out here rather than by writing the
// preference back, so that returning to the class that does have the tab returns to the
// tab the teacher left open.
//
// An unrecognized name falls back too, which covers a remembered tab that no longer
// exists: the assignment list used to be one of its own and is now a way of looking at
// grades.
//
// The fallback is Grades, and where a class has switched Grades off, the first tab its
// bar draws -- which is never nothing, because Setup cannot be switched off.
//
// Grades first rather than simply the first tab, though the bar now opens on Setup: a
// teacher moving to a class that has not got the tab they were on wants the spreadsheet,
// which is where they spend their days, not the screen for setting a class up. Taking
// the first tab instead would have put every one of them in Setup.
export function viewFor(chosen: string, section: Section | undefined): ViewSpec {
  const shown = tabsFor(section)
  const first = shown.find((t) => t.key === 'grid') ?? shown[0] ?? tabSpecs.setup
  const spec = specs[chosen as View] as ViewSpec | undefined
  if (spec === undefined) return first
  // Settings and adding a class are not tabs, so a class not showing them is not a thing
  // that can be true.
  if (spec.label === undefined) return spec
  return shown.some((t) => t.key === spec.key) ? spec : first
}
