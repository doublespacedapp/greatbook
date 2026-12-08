import { z } from 'zod'

// Which tabs a class has, and the order its bar draws them in.
//
// One list rather than two, because those are two halves of one decision: a teacher
// saying they take no behavior notes and a teacher saying Reports comes first are both
// saying what their bar is. It replaced five booleans on the grading policy, which could
// only answer the first half and only about five of the tabs.
//
// Kept on the class rather than in interface preferences, where the five booleans were
// already kept and for the same reason: which tabs a class has is a fact about the class.
// A teacher running a homeroom and a lab section wants a different bar on each, and the
// arrangement travels with the class into a backup, a copy, and a template.

// Every tab that can be in the bar, in the order a class starts with: what it is made of,
// then what goes in, then what that adds up to.
//
// Not the same list as View. Settings and adding a class are reached from their own
// buttons rather than from the bar, so they are not tabs and cannot be arranged or
// switched off.
export const TabKey = z.enum([
  // First, because nothing else on the bar has anything to show until it has been through:
  // a class with no students and no subjects is an empty grid, an empty chart and an empty
  // card. It used to be last, on the grounds that it is the one tab not about the class's
  // work -- which is true of a class already set up, and no help at all to a teacher in
  // September.
  'setup',
  // The spreadsheet. The tab a teacher is in most days.
  'grid',
  // Beside the grid rather than inside it: a benchmark is not an assignment, and the
  // screening a class does three times a year is read on its own terms.
  'benchmarks',
  // Its own tab rather than a panel anywhere: what happened is read against the roster and
  // the calendar, not against a score, and it is the one tab where nothing on the screen is
  // a grade.
  'behaviors',
  // Beside behaviors, and apart from it for the same reason: reaching a family is not a
  // mark, and the tab exists to answer a question -- who have I called -- that nothing
  // else in the app can answer.
  'contacts',
  // After the four that record something and before the two that read them back, because
  // it is neither: it is where a teacher looks to see the shape of a day.
  'calendar',
  // The columns a class keeps for itself. Beside the calendar for the same reason: a
  // teacher opens it to read how the class is arranged, and arranging it is what they do
  // next.
  'lists',
  // Trends and Reports both read the other tabs back, so they come after them.
  'trends',
  'reportCards',
])
export type TabKey = z.infer<typeof TabKey>

// Every tab a class may switch off. Setup is not one of them and cannot be made one: a
// class with no Setup tab has nowhere to turn anything back on.
//
// Taken out of TabKey rather than listed again, so a tab added above is switchable
// without anyone remembering to add it here, and so the two lists cannot disagree.
export const HideableTab = TabKey.exclude(['setup'])
export type HideableTab = z.infer<typeof HideableTab>

// One row of a class's bar. Setup carries no `shown` at all, so a bar with Setup switched
// off is not a document this app can write or read -- rather than a rule enforced on the
// way in and hoped for everywhere else.
export const TabChoice = z.discriminatedUnion('tab', [
  z.object({ tab: z.literal('setup') }),
  z.object({ tab: HideableTab, shown: z.boolean() }),
])
export type TabChoice = z.infer<typeof TabChoice>

// The bar itself. An array rather than the sortOrder fields the rest of the app orders
// rows by: those are for maps of rows minted at runtime, and the tabs are a closed set
// with nothing to mint.
export const TabBar = z.array(TabChoice)
export type TabBar = z.infer<typeof TabBar>

// What a class that has never said gets. A Record rather than a list, so a tab added to
// TabKey does not compile until this says whether a new class starts with it.
//
// The four a class cannot do without start on. The five that were optional before this
// existed start off, which is what they did before: a class that gives no screeners and
// logs no behavior should not open on a bar full of tabs it will never press.
export const TAB_STARTS_ON: Record<HideableTab, boolean> = {
  grid: true,
  trends: true,
  reportCards: true,
  benchmarks: false,
  behaviors: false,
  contacts: false,
  calendar: false,
  lists: false,
}
