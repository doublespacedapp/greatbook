import { createStore } from 'zustand/vanilla'
import { persist } from 'zustand/middleware'

import { DEFAULT_GAP_MINUTES } from '@/domain/compute'
import type { CalendarDate, DateRange, TimeOfDay } from '@/domain/dates'
import type {
  AntecedentId,
  BehaviorId,
  BehaviorRecordId,
  BenchmarkId,
  ConsequenceId,
  ContactMethodId,
  ListCategoryId,
  ListId,
  SectionId,
  StandardId,
  StudentId,
  SubjectId,
} from '@/domain/ids'
import type { BehaviorKind } from '@/domain/schema'

// Interface preferences, kept apart from the gradebook document so a UI tweak
// never changes the document's schema version. Stored in localStorage.

export type HeaderColor = 'none' | 'subject' | 'standard'

// Two ways of looking at the same work, not two places to go. The spreadsheet is where
// scores are entered; the list is where a teacher finds, checks, and fixes what was set.
// Each tab remembers which it was left in.
export type Layout = 'grid' | 'list'

// Which way the Data tab is being looked at: the charts, or the figures behind them.
//
// Its own pair rather than Layout's grid and list, because the difference is not how a
// table is drawn. A chart answers "how has this been going" at a glance and a table
// answers a question nobody anticipated, and a teacher moves between the two on purpose.
//
// Remembered like every other tab's way of looking, so a teacher who works in the table
// finds the table when they come back.
export type TrendsWay = 'chart' | 'data'

// One row of the Setup rail. Not a View: Setup is one tab, and these are the panels
// inside it. Here rather than in the rail itself because the preference that remembers
// which one is open lives here, and the tour names one on every stop about Setup.
export type SetupPanel =
  | 'class'
  | 'students'
  | 'subjects'
  | 'grading'
  | 'categories'
  | 'standards'
  | 'behaviors'
  | 'contacts'
  | 'calendar'
  | 'lists'

export type View =
  // Its own tab rather than a panel anywhere: what happened is read against the roster
  // and the calendar, not against a score, and it is the one tab where nothing on the
  // screen is a grade.
  | 'behaviors'
  // Beside behaviors, and apart from it for the same reason: reaching a family is not a
  // mark, and the tab exists to answer a question -- who have I called -- that nothing
  // else in the app can answer.
  | 'contacts'
  | 'grid'
  // Beside the grid rather than inside it: a benchmark is not an assignment, and the
  // screening a class does three times a year is read on its own terms.
  | 'benchmarks'
  // When the class meets and who is out of the room. Beside the data tabs rather than
  // inside Setup, because a teacher opens it to look at a day rather than to arrange one.
  | 'calendar'
  // The columns a class keeps for itself. Beside the calendar rather than inside Setup for
  // the same reason: a teacher opens it to read how the class is arranged, and arranging it
  // is what they do next.
  | 'lists'
  | 'reportCards'
  | 'trends'
  | 'setup'
  // About the app rather than about one class, which is why it is not a panel inside
  // Setup: where the gradebook is kept and what copies are made of it have nothing to do
  // with whichever class the teacher happens to have selected.
  | 'settings'
  | 'newClass'

// What every data tab narrows by, and the one thing they share.
//
// The date range is shared deliberately, as the grading period it replaced was: a teacher
// who narrows the grades grid to two weeks and then opens Behaviors is asking about that
// two weeks. Null means they have not chosen, which is not the same as a range with both
// ends open -- see src/ui/lib/date-range.ts, the one place that turns this into an answer.
// Each tab supplies its own fallback for null, because the grids want the current period
// and Benchmarks wants every date.
//
// Search text and each tab's own dropdowns are emphatically not shared. A word typed on
// Behaviors must not narrow Contacts, which is the trap a single filter object invites.
export type SharedFilters = {
  // null means the teacher has not chosen, and each tab falls back to its own default.
  // Not the same as a range with both ends open, which is a teacher asking for every date.
  range: DateRange | null
}

// The grades tab, in both its shapes: the same filters whether the teacher is looking at
// the spreadsheet or the list. They used to be two sets -- the list kept its own in
// component state -- so narrowing to a subject on one side and switching sides lost it.
//
// Each narrowing is a list, and the empty list means every: a teacher looking at Reading
// and Math together is asking one question about two subjects, not two questions. No
// sentinel standing for "all", because an empty list already is that answer and a value
// meaning all is one a predicate has to remember not to match.
export type GradeFilters = {
  subjectIds: readonly SubjectId[]
  standardIds: readonly StandardId[]
  categoryIds: readonly string[]
  search: string
}

// What the behavior log is narrowed to. Every list is empty by default, because a teacher
// opening the tab wants the class and narrowing is what they do next.
export type BehaviorFilters = {
  studentIds: readonly StudentId[]
  behaviorIds: readonly BehaviorId[]
  antecedentIds: readonly AntecedentId[]
  consequenceIds: readonly ConsequenceId[]
  // Interfering, desired, or both. A list like every other filter here, and empty means
  // every record the same way: with two kinds, both of them ticked and neither of them
  // ticked narrow to the same thing, and a teacher reads the second as All.
  //
  // The calendar's own control over the same two kinds is the one that differs, and
  // deliberately: it says what to draw rather than what to keep, so empty there is nothing.
  // See CalendarBehaviors.
  kinds: readonly BehaviorKind[]
  search: string
  sort: LogSort
}

// What the contact log is narrowed to. Two ids rather than the behavior log's three,
// because a contact has no antecedent: nothing came before a phone call except the
// decision to make it.
export type ContactFilters = {
  studentIds: readonly StudentId[]
  methodIds: readonly ContactMethodId[]
  search: string
  sort: LogSort
}

// How a log is ordered. Newest first is what both open on, because both are read by a
// teacher looking back at what has happened.
export type LogSort = 'newest' | 'oldest' | 'student'

// benchmarkId is which test the grid is showing, not a filter that hides things. The
// grid's columns are one test's sittings, so exactly one test is always chosen; null means
// "whichever comes first", settled when the view opens.
//
// subjectIds narrows the list layout alone. The grid reads every test in the class: it
// shows one test at a time and names which, so a subject narrowing there only took tests
// out of the picker with nothing on screen saying why -- and a subject chosen on the list
// did it to the grid, the two layouts sharing this one choice.
export type BenchmarkFilters = {
  subjectIds: readonly SubjectId[]
  benchmarkId: BenchmarkId | null
  search: string
}

// How much of the calendar is on screen at once.
//
// Its own type rather than a third value on Layout, which four other tabs and the tour
// read as "spreadsheet or list". These three are not two shapes of one thing either: a day
// is where what is happening now is read, a week is the schedule itself, and a month is the
// calendar.
export type CalendarSpan = 'day' | 'week' | 'month'

// Which of the two readings of the calendar is on show.
//
// Apart from CalendarSpan rather than folded into it, because the two are different
// questions and a control that mixed them would offer "Day, Week, Month, Plan" as though
// Plan were a fourth length of time. A teacher chooses a span and a mode independently:
// the plan for a day, the schedule for a month, and every other pairing.
//
// Schedule is when the class meets and is drawn to scale. Plan is what it is doing and is
// drawn as a table -- to scale, the twenty-minute block gets no room for its writing and
// the hour-long one gets more than it needs.
export type CalendarMode = 'schedule' | 'plan'

// Which behaviors the calendar draws, as the one control that answers it.
//
// The kinds themselves, so the picker and the records cannot come to mean different things
// by them. See BehaviorKind in domain/schema/behavior.ts.
//
// The list says what is drawn rather than what is hidden, which is the one place in the app
// where an empty list means nothing rather than everything: this chooses an overlay, where
// every other picker narrows a list that is already on screen. Off and All stopped being
// answers of their own -- there are two kinds, so both of them is all of them and neither
// of them is off -- and the trigger says None for the empty list so the difference can be
// read rather than inferred.
export type CalendarBehaviors = readonly BehaviorKind[]

// What the Calendar tab is narrowed to, and which day it is looking at.
//
// The date is its own field rather than coming from the shared range, and this is the one
// tab where that is right: every other tab narrows a list of records to a stretch of the
// calendar, and this one is *at* a date. A teacher who set the grades grid to Quarter 2
// has not asked to be taken to November in their week.
export type CalendarFilters = {
  // The date in view. null means today, settled when the view opens, so a preference
  // stored in September does not open in September six months later.
  on: CalendarDate | null
  studentId: StudentId | null
  // The teacher's other classes, drawn behind this one's week as context.
  //
  // A preference rather than anything in the document, and that is what makes this safe:
  // the per-class scoping every other tab keeps is untouched, nothing is written across
  // classes, and the blocks that arrive from elsewhere are read-only. What it answers is
  // the question a secondary teacher has that a per-class week cannot -- "what is my
  // Tuesday" -- when their Tuesday is five classes.
  //
  // Held even for classes the teacher later removes: stale ids are filtered where they are
  // read, which is what every other id-holding preference does.
  alsoSections: readonly SectionId[]
}

// Which hours the schedule grid draws, where a teacher has said.
//
// Beside calendarSpan rather than inside calendarFilters: a filter narrows which records a
// tab shows, and this narrows nothing -- it is how the grid is drawn, which is the question
// the span answers too.
//
// Per class, keyed by section id, and absent for a class whose teacher has not said. Absent
// is not the same as "the default written down": the default is worked out from the blocks
// (see windowFor), so a class that has never been touched goes on following its blocks
// rather than being pinned to whatever the default was on the day the preference was made.
//
// Held even for classes the teacher later removes, which is what every other id-keyed
// preference here does; a stale key is read by nobody.
// Either end on its own, because either end is a whole answer: a teacher who wants the
// empty afternoon off the bottom of the grid has said what they want, and being made to
// name a start as well is being asked for an answer they do not have. An end left out takes
// the worked-out default. Both left out is nothing said, and the key is deleted.
// How the behavior charts count: every record on its own, or a child's records joined into
// episodes when each starts within gapMinutes of the last one ending. See
// domain/compute/behavior-episodes.ts.
//
// The gap is kept while counting records on their own, so a teacher who switches back to
// episodes finds the number they set rather than the default.
//
// One answer for every class and shared by the charts and the table, unlike their filters.
// It is how a behavior is counted rather than which behaviors are shown, and two screens
// counting the same log two ways would disagree about what happened.
export type BehaviorCountingPref = { mode: 'isolated' | 'episodes'; gapMinutes: number }

export const defaultBehaviorCounting: BehaviorCountingPref = {
  mode: 'isolated',
  gapMinutes: DEFAULT_GAP_MINUTES,
}

export type CalendarHours = { from?: TimeOfDay | undefined; to?: TimeOfDay | undefined }

export type UiPrefs = {
  view: View
  sectionId: SectionId | null
  // The date range, shared by every tab.
  shared: SharedFilters
  gradeFilters: GradeFilters
  benchmarkFilters: BenchmarkFilters
  behaviorFilters: BehaviorFilters
  contactFilters: ContactFilters
  calendarFilters: CalendarFilters
  listFilters: ListFilters
  gradesLayout: Layout
  trendsWay: TrendsWay
  benchmarksLayout: Layout
  behaviorsLayout: Layout
  contactsLayout: Layout
  calendarSpan: CalendarSpan
  calendarMode: CalendarMode
  calendarHours: Readonly<Record<string, CalendarHours>>
  // Which behaviors the calendar draws over when the class meets.
  //
  // Four answers rather than on and off, because the question a teacher brings to this is
  // usually one-sided: what is going wrong on a Tuesday afternoon, or whether the thing they
  // have been reinforcing is landing. Both kinds at once is the honest whole picture and the
  // harder one to read, so it is offered and not forced.
  //
  // 'off' is one of the four rather than a separate switch beside them. A dropdown with an
  // off in it is one control answering one question; a switch and a dropdown would be two
  // controls that can disagree -- switched off and set to Interfering is a state with nothing
  // to show for itself.
  //
  // Beside calendarSpan rather than inside calendarFilters, for the reason calendarHours is:
  // a filter narrows which of a tab's own records are shown, and this adds a second kind of
  // record to the screen. Off by default, because the calendar's own job is the timetable
  // and a teacher asks this question on purpose.
  //
  // One answer for every class rather than one per class, unlike calendarHours. What it
  // holds is which question the teacher is asking this afternoon, not how a particular
  // class's grid is drawn, and a teacher comparing two classes' Tuesdays should not have to
  // set it twice. A class that keeps no behavior log has no control at all, and the views
  // read the tab as well as this before they draw anything -- see calendar-view.
  calendarBehaviors: CalendarBehaviors
  behaviorCounting: BehaviorCountingPref
  // Which record the Behaviors tab should open on when it is next shown, set by the
  // calendar on the way there and cleared by the tab once it has been read.
  //
  // A one-shot handoff rather than remembered state, which is why it is left out of
  // partialize below: a panel that reopened itself on next launch would be an app that
  // could not be closed on a record. The panel's own state stays local to BehaviorsView;
  // this only says where to open it.
  //
  // Here rather than passed as a prop because the two tabs never meet: each is shown by
  // the shell in its own turn, and the prefs store is the seam they already share -- the
  // same one the Setup panel uses to send a teacher to a filtered log.
  behaviorsOpenAt: { studentId: StudentId; date: CalendarDate; recordId: BehaviorRecordId } | null
  listsLayout: Layout
  // Assignment headers take the color of their subject or first standard.
  headerColor: HeaderColor
  // Cells are shaded by the level their score converts to.
  shadeByPerformance: boolean
  // The Trends table shades its figures the same way: a level's color behind a mark, a
  // range's color behind a benchmark score. Its own switch, because a teacher who wants a
  // plain grid to type into may still want a colored table to read.
  shadeDataTable: boolean
  // Whether a cell says what it will take once a teacher has settled on it. On by
  // default: neither the keys nor the codes are guessable, and the only place they were
  // written down was a tour stop a teacher sees once.
  cellHints: boolean
  // Which row of the Setup rail is open.
  //
  // Remembered rather than starting on Class every time, the way every tab remembers the
  // way it was left in. A teacher setting a class up leaves Setup to look at something
  // and comes back to carry on, and arriving back at the top of the rail each time meant
  // finding their place again. It also gives the tour a row to open before it points at
  // one, the way it already opens the layout a stop needs.
  //
  // App-wide rather than per class, like the theme and the layouts: it is where the
  // teacher was, not a fact about the class, so it is not reset when the class changes.
  setupPanel: SetupPanel
  theme: 'light' | 'dark' | 'system'
  // Whether backups happen on their own once somewhere has been settled for them. On
  // by default: a teacher who never opens Setup is exactly the teacher who most needs a
  // backup to exist.
  autoBackup: boolean
  // How old the last backup may get before the app says so. Only used while backups are
  // not happening on their own, because there is nothing to remind anyone of otherwise.
  backupReminderDays: number
  // Whether the line saying backups have nowhere to go has been waved away. Kept so it
  // is said once rather than at every opening; Setup goes on saying it for as long as
  // it is true.
  autoBackupNoticeDismissed: boolean
  // Whether the line saying the gradebook itself is kept nowhere but this browser has
  // been waved away. Separate from the one above because they are about different
  // things: that one is about the backups, this one is about the gradebook.
  keptOnlyHereNoticeDismissed: boolean
  // Whether the teacher was let past the screen asking where their gradebook should be
  // kept, without answering it.
  //
  // That screen is the one thing in the app that blocks, and it can only be got past by
  // choosing a file -- which is right until the file dialog is one a school has forbidden
  // by policy. The dialog exists there, so the app lets the teacher in, and then every
  // attempt fails and there is no way forward and no way to Settings. Locked out with no
  // gradebook is worse than in with one copy and a line saying so, so after a couple of
  // failed attempts there is a way through, and the banner takes over the asking.
  carriedOnWithoutAFile: boolean
  // Whether the app looks for a new version of itself while it runs.
  //
  // On by default, and the only thing in the app that reaches the network unasked. A
  // teacher who never opens Settings is exactly the teacher who will otherwise run the
  // same build for a year, including whichever bug is fixed next; so the default is to
  // check, and the About section says plainly what is contacted and that nothing about
  // them or their gradebook goes with the request.
  checkForUpdates: boolean
  // Whether the offer to install the app has been waved away.
  installOfferDismissed: boolean
  // Which stops of the guided tour this teacher has actually been shown, and which they
  // waved away when they were offered.
  //
  // Stops rather than tours, and two lists rather than a single "the tour is done", so
  // that a stop added in a later release can be offered on its own: it is in neither
  // list, where everything the teacher has already read is in one of them. Recording
  // them as they are shown is also what lets a tour be left halfway and picked up
  // without replaying the beginning.
  seenTourStops: string[]
  declinedTourStops: string[]

  setView: (view: View) => void
  setSection: (sectionId: SectionId | null) => void
  setShared: (patch: Partial<SharedFilters>) => void
  setGradeFilters: (patch: Partial<GradeFilters>) => void
  setBenchmarkFilters: (patch: Partial<BenchmarkFilters>) => void
  setBehaviorFilters: (patch: Partial<BehaviorFilters>) => void
  setContactFilters: (patch: Partial<ContactFilters>) => void
  setGradesLayout: (layout: Layout) => void
  setTrendsWay: (way: TrendsWay) => void
  setBenchmarksLayout: (layout: Layout) => void
  setBehaviorsLayout: (layout: Layout) => void
  setContactsLayout: (layout: Layout) => void
  setCalendarFilters: (patch: Partial<CalendarFilters>) => void
  setCalendarSpan: (span: CalendarSpan) => void
  setCalendarMode: (mode: CalendarMode) => void
  // null puts the class back to following its blocks, which is not the same as writing the
  // default down. See CalendarHours.
  setCalendarHours: (sectionId: SectionId, hours: CalendarHours | null) => void
  setCalendarBehaviors: (which: CalendarBehaviors) => void
  setBehaviorCounting: (patch: Partial<BehaviorCountingPref>) => void
  // null is the Behaviors tab saying it has read the handoff and opened on it.
  setBehaviorsOpenAt: (at: UiPrefs['behaviorsOpenAt']) => void
  setListFilters: (patch: Partial<ListFilters>) => void
  setListsLayout: (layout: Layout) => void
  setHeaderColor: (mode: HeaderColor) => void
  setShadeByPerformance: (on: boolean) => void
  setShadeDataTable: (on: boolean) => void
  setCellHints: (on: boolean) => void
  setSetupPanel: (panel: SetupPanel) => void
  setTheme: (theme: UiPrefs['theme']) => void
  setAutoBackup: (on: boolean) => void
  setBackupReminderDays: (days: number) => void
  setAutoBackupNoticeDismissed: (dismissed: boolean) => void
  setKeptOnlyHereNoticeDismissed: (dismissed: boolean) => void
  setCarriedOnWithoutAFile: (carried: boolean) => void
  setCheckForUpdates: (on: boolean) => void
  setInstallOfferDismissed: (dismissed: boolean) => void
  // Add rather than set, because a stop is shown once and there is no path that unshows
  // one. Both ignore what they already hold, so a stop cannot be recorded twice.
  noteTourStopsSeen: (ids: readonly string[]) => void
  noteTourStopsDeclined: (ids: readonly string[]) => void
  // Retaking the tour from the beginning, which is the one thing that has to forget.
  forgetTourStops: () => void
}

export const defaultShared: SharedFilters = { range: null }

export const defaultGradeFilters: GradeFilters = {
  subjectIds: [],
  standardIds: [],
  categoryIds: [],
  search: '',
}

export const defaultBenchmarkFilters: BenchmarkFilters = {
  subjectIds: [],
  benchmarkId: null,
  search: '',
}

export const defaultBehaviorFilters: BehaviorFilters = {
  studentIds: [],
  behaviorIds: [],
  antecedentIds: [],
  consequenceIds: [],
  kinds: [],
  search: '',
  sort: 'newest',
}

export const defaultContactFilters: ContactFilters = {
  studentIds: [],
  methodIds: [],
  search: '',
  sort: 'newest',
}

export const defaultCalendarFilters: CalendarFilters = {
  on: null,
  studentId: null,
  alsoSections: [],
}

// What the Lists tab is narrowed to, and which column the grouped view is showing.
//
// listId is which column the list layout draws rather than a filter that hides anything --
// the grouped view is one column at a time, so exactly one is always chosen and null means
// "whichever comes first", settled when the view opens. That is the shape
// benchmarkFilters.benchmarkId already has, and for the same reason.
//
// The search and the categories narrow the grid's columns and nothing else. The grouped
// view is already one column at a time, chosen by name, so there is nothing for them to do
// there.
export type ListFilters = {
  listId: ListId | null
  studentId: StudentId | null
  search: string
  categoryIds: ListCategoryId[]
}

export const defaultListFilters: ListFilters = {
  listId: null,
  studentId: null,
  search: '',
  categoryIds: [],
}

// Union, keeping the order things were added in. Both tour lists only ever grow, and
// neither cares about order, but a stable one keeps what is written to localStorage
// diffable while this is being worked on.
function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

// One stored filter object with its single ids turned into lists of one.
//
// The old keys are left out of what comes back rather than removed from what went in, so a
// stored file does not keep carrying a name nothing reads. Every other key is copied first,
// so a list already there from a default is overwritten by the single id the teacher set
// whichever order the two are in.
function widen(filters: unknown, pairs: readonly (readonly [string, string])[]) {
  const held = asRecord(filters)
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(held)) {
    if (!pairs.some(([was]) => was === key)) out[key] = value
  }
  for (const [was, now] of pairs) {
    if (!(was in held)) continue
    const one = held[was]
    out[now] = typeof one === 'string' ? [one] : []
  }
  return out
}

// Every stored filter in the shape the app now reads. See the note on `merge`, which is
// where this is applied and why it is not a migration step.
//
// Each is spread over its defaults, so a key added outright -- the behavior log's kind --
// arrives set rather than missing.
function widenedFilters(persisted: unknown) {
  const p = asRecord(persisted)
  const was = p['calendarBehaviors']
  return {
    gradeFilters: {
      ...defaultGradeFilters,
      ...widen(p['gradeFilters'], [
        ['subjectId', 'subjectIds'],
        ['standardId', 'standardIds'],
        ['categoryId', 'categoryIds'],
      ]),
    },
    benchmarkFilters: {
      ...defaultBenchmarkFilters,
      ...widen(p['benchmarkFilters'], [['subjectId', 'subjectIds']]),
    },
    behaviorFilters: {
      ...defaultBehaviorFilters,
      ...widen(p['behaviorFilters'], [
        ['studentId', 'studentIds'],
        ['behaviorId', 'behaviorIds'],
        ['antecedentId', 'antecedentIds'],
        ['consequenceId', 'consequenceIds'],
        ['kind', 'kinds'],
      ]),
    },
    // Nothing to widen, only a key added outright: a stored Lists filter from before the
    // categories has no list of them, and a picker handed undefined cannot draw.
    listFilters: { ...defaultListFilters, ...asRecord(p['listFilters']) },
    contactFilters: {
      ...defaultContactFilters,
      ...widen(p['contactFilters'], [
        ['studentId', 'studentIds'],
        ['methodId', 'methodIds'],
      ]),
    },
    // The calendar's overlay, which was a single answer out of off, all, and the two kinds
    // before it became the kinds themselves. Off and All are not kinds, so they widen by
    // hand: off is nothing drawn, all is both.
    // A key added outright, spread over its default so a stored value missing a field still
    // reads whole.
    behaviorCounting: { ...defaultBehaviorCounting, ...asRecord(p['behaviorCounting']) },
    calendarBehaviors:
      typeof was === 'string'
        ? was === 'off'
          ? []
          : was === 'all'
            ? (['interfering', 'desired'] satisfies BehaviorKind[])
            : [was as BehaviorKind]
        : Array.isArray(was)
          ? (was as BehaviorKind[])
          : [],
  }
}

function added(existing: readonly string[], ids: readonly string[]): string[] {
  return [...existing, ...ids.filter((id) => !existing.includes(id))]
}

export function createUiPrefsStore(storageName = 'greatbook-ui') {
  return createStore<UiPrefs>()(
    persist(
      (set) => ({
        view: 'grid',
        sectionId: null,
        shared: defaultShared,
        gradeFilters: defaultGradeFilters,
        benchmarkFilters: defaultBenchmarkFilters,
        behaviorFilters: defaultBehaviorFilters,
        contactFilters: defaultContactFilters,
        calendarFilters: defaultCalendarFilters,
        listFilters: defaultListFilters,
        gradesLayout: 'grid',
        // The charts, because that is what this tab has always opened on and what a
        // teacher glancing at it wants. The table is a question, and a question is asked
        // on purpose.
        trendsWay: 'chart',
        benchmarksLayout: 'grid',
        behaviorsLayout: 'grid',
        contactsLayout: 'grid',
        calendarSpan: 'week',
        // The schedule, which is what this tab was before Plan existed and what a teacher
        // opening it expects to find.
        calendarMode: 'schedule',
        // Empty, so every class starts out following its own blocks. Not reset by
        // setSection below: it holds every class's answer at once, and switching class is
        // not a teacher withdrawing what they said about the one they left.
        calendarHours: {},
        calendarBehaviors: [],
        behaviorCounting: defaultBehaviorCounting,
        behaviorsOpenAt: null,
        listsLayout: 'grid',
        headerColor: 'subject',
        shadeByPerformance: false,
        shadeDataTable: false,
        cellHints: true,
        setupPanel: 'class',
        theme: 'system',
        autoBackup: true,
        backupReminderDays: 14,
        autoBackupNoticeDismissed: false,
        keptOnlyHereNoticeDismissed: false,
        carriedOnWithoutAFile: false,
        checkForUpdates: true,
        installOfferDismissed: false,
        seenTourStops: [],
        declinedTourStops: [],
        setView: (view) => {
          set({ view })
        },
        setSection: (sectionId) => {
          set({
            sectionId,
            shared: defaultShared,
            gradeFilters: defaultGradeFilters,
            benchmarkFilters: defaultBenchmarkFilters,
            behaviorFilters: defaultBehaviorFilters,
            calendarFilters: defaultCalendarFilters,
            listFilters: defaultListFilters,
            contactFilters: defaultContactFilters,
          })
        },
        setShared: (patch) => {
          set((s) => ({ shared: { ...s.shared, ...patch } }))
        },
        setGradeFilters: (patch) => {
          set((s) => ({ gradeFilters: { ...s.gradeFilters, ...patch } }))
        },
        setBenchmarkFilters: (patch) => {
          set((s) => ({ benchmarkFilters: { ...s.benchmarkFilters, ...patch } }))
        },
        setBehaviorFilters: (patch) => {
          set((s) => ({ behaviorFilters: { ...s.behaviorFilters, ...patch } }))
        },
        setContactFilters: (patch) => {
          set((s) => ({ contactFilters: { ...s.contactFilters, ...patch } }))
        },
        setGradesLayout: (gradesLayout) => {
          set({ gradesLayout })
        },
        setTrendsWay: (trendsWay) => {
          set({ trendsWay })
        },
        setBenchmarksLayout: (benchmarksLayout) => {
          set({ benchmarksLayout })
        },
        setBehaviorsLayout: (behaviorsLayout) => {
          set({ behaviorsLayout })
        },
        setContactsLayout: (contactsLayout) => {
          set({ contactsLayout })
        },
        setCalendarFilters: (patch) => {
          set((s) => ({ calendarFilters: { ...s.calendarFilters, ...patch } }))
        },
        setCalendarSpan: (calendarSpan) => {
          set({ calendarSpan })
        },
        setCalendarMode: (calendarMode) => {
          set({ calendarMode })
        },
        setCalendarHours: (sectionId, hours) => {
          set((s) => {
            // Dropped rather than set to the default, so that a class put back reads as one
            // whose teacher never said -- and goes on following its blocks. Rebuilt without
            // the key rather than deleted from a copy, which the lint rule asks for.
            if (hours === null) {
              return {
                calendarHours: Object.fromEntries(
                  Object.entries(s.calendarHours).filter(([id]) => id !== sectionId),
                ),
              }
            }
            return { calendarHours: { ...s.calendarHours, [sectionId]: hours } }
          })
        },
        setCalendarBehaviors: (calendarBehaviors) => {
          set({ calendarBehaviors })
        },
        setBehaviorCounting: (patch) => {
          set((s) => ({ behaviorCounting: { ...s.behaviorCounting, ...patch } }))
        },
        setBehaviorsOpenAt: (behaviorsOpenAt) => {
          set({ behaviorsOpenAt })
        },
        setListFilters: (patch) => {
          set((s) => ({ listFilters: { ...s.listFilters, ...patch } }))
        },
        setListsLayout: (listsLayout) => {
          set({ listsLayout })
        },
        setHeaderColor: (headerColor) => {
          set({ headerColor })
        },
        setShadeByPerformance: (shadeByPerformance) => {
          set({ shadeByPerformance })
        },
        setShadeDataTable: (shadeDataTable) => {
          set({ shadeDataTable })
        },
        setCellHints: (cellHints) => {
          set({ cellHints })
        },
        setSetupPanel: (setupPanel) => {
          set({ setupPanel })
        },
        setTheme: (theme) => {
          set({ theme })
        },
        setAutoBackup: (autoBackup) => {
          set({ autoBackup })
        },
        setBackupReminderDays: (backupReminderDays) => {
          set({ backupReminderDays })
        },
        setAutoBackupNoticeDismissed: (autoBackupNoticeDismissed) => {
          set({ autoBackupNoticeDismissed })
        },
        setKeptOnlyHereNoticeDismissed: (keptOnlyHereNoticeDismissed) => {
          set({ keptOnlyHereNoticeDismissed })
        },
        setCarriedOnWithoutAFile: (carriedOnWithoutAFile) => {
          set({ carriedOnWithoutAFile })
        },
        setCheckForUpdates: (checkForUpdates) => {
          set({ checkForUpdates })
        },
        setInstallOfferDismissed: (installOfferDismissed) => {
          set({ installOfferDismissed })
        },
        noteTourStopsSeen: (ids) => {
          set((s) => ({ seenTourStops: added(s.seenTourStops, ids) }))
        },
        noteTourStopsDeclined: (ids) => {
          set((s) => ({ declinedTourStops: added(s.declinedTourStops, ids) }))
        },
        forgetTourStops: () => {
          set({ seenTourStops: [], declinedTourStops: [] })
        },
      }),
      {
        name: storageName,
        version: 17,
        partialize: (s) => ({
          view: s.view,
          sectionId: s.sectionId,
          shared: s.shared,
          gradeFilters: s.gradeFilters,
          benchmarkFilters: s.benchmarkFilters,
          behaviorFilters: s.behaviorFilters,
          contactFilters: s.contactFilters,
          calendarFilters: s.calendarFilters,
          gradesLayout: s.gradesLayout,
          trendsWay: s.trendsWay,
          benchmarksLayout: s.benchmarksLayout,
          behaviorsLayout: s.behaviorsLayout,
          contactsLayout: s.contactsLayout,
          calendarSpan: s.calendarSpan,
          calendarMode: s.calendarMode,
          calendarHours: s.calendarHours,
          calendarBehaviors: s.calendarBehaviors,
          behaviorCounting: s.behaviorCounting,
          listFilters: s.listFilters,
          listsLayout: s.listsLayout,
          headerColor: s.headerColor,
          shadeByPerformance: s.shadeByPerformance,
          shadeDataTable: s.shadeDataTable,
          cellHints: s.cellHints,
          setupPanel: s.setupPanel,
          theme: s.theme,
          autoBackup: s.autoBackup,
          backupReminderDays: s.backupReminderDays,
          autoBackupNoticeDismissed: s.autoBackupNoticeDismissed,
          keptOnlyHereNoticeDismissed: s.keptOnlyHereNoticeDismissed,
          carriedOnWithoutAFile: s.carriedOnWithoutAFile,
          checkForUpdates: s.checkForUpdates,
          installOfferDismissed: s.installOfferDismissed,
          seenTourStops: s.seenTourStops,
          declinedTourStops: s.declinedTourStops,
        }),
        // Version 1 stored a single colorMode; version 2 added a text size setting
        // that is now a fixed part of the design.
        migrate: (persisted, version) => {
          const p = persisted as Record<string, unknown>
          if (version < 2) {
            const colorMode = p['colorMode']
            p['headerColor'] =
              colorMode === 'standard'
                ? 'standard'
                : colorMode === 'none' || colorMode === 'performance'
                  ? 'none'
                  : 'subject'
            p['shadeByPerformance'] = colorMode === 'performance'
            delete p['colorMode']
          }
          if (version < 3) delete p['textSize']
          // Version 4 remembered which benchmark scale the grid was filtered to. Scales
          // stopped being their own thing when a benchmark became a test with sittings
          // under it, so there is nothing to carry across.
          if (version < 5) p['benchmarkFilters'] = defaultBenchmarkFilters
          // Version 6 added the guided tour. Both lists start empty rather than being
          // filled in as though the tour had been taken: nobody has seen it, including
          // the teachers who were already using the app before it existed, so they are
          // offered it once like everyone else.
          if (version < 6) {
            p['seenTourStops'] = []
            p['declinedTourStops'] = []
          }
          // Version 7 added the behaviors tab. Its layout and its filters start where a
          // teacher opening the tab for the first time would want them, which is the same
          // place a fresh install starts.
          if (version < 7) {
            p['behaviorsLayout'] = 'grid'
            p['behaviorFilters'] = defaultBehaviorFilters
          }
          // Version 8 added the contacts tab, on version 7's pattern: its layout and its
          // filters start where a teacher opening the tab for the first time would want
          // them, which is where a fresh install starts.
          if (version < 8) {
            p['contactsLayout'] = 'grid'
            p['contactFilters'] = defaultContactFilters
          }
          // Version 9 let the app look for a new version of itself. On for everyone,
          // including teachers already using the app: a stored preference set before the
          // setting existed cannot be a decision anyone made, and being offered a fix is
          // the point. Settings is where it is turned off.
          if (version < 9) p['checkForUpdates'] = true
          // Version 10 added the consequence to the behavior log's filters. Only the new
          // handle is reset, so a teacher who had the log narrowed to one child finds it
          // that way still.
          if (version < 10) {
            const behaviorFilters = p['behaviorFilters']
            p['behaviorFilters'] =
              typeof behaviorFilters === 'object' && behaviorFilters !== null
                ? { ...behaviorFilters, consequenceId: null }
                : defaultBehaviorFilters
          }
          // Version 11 turned the grading-period choice into a date range, split the
          // grades tab's filters out of the shared object, and gave every tab a search
          // box and a sort order.
          //
          // The teacher's own choice is carried across where it can be. A period they had
          // chosen is now the dates that period had -- looked up here would need the
          // gradebook, which this does not have, so a chosen period becomes "not chosen"
          // and the tab opens on the period today falls in. That is the same answer for
          // any teacher whose choice was the current period, which is nearly all of them;
          // "all periods" is the one choice that carries exactly.
          if (version < 11) {
            const old = p['filters']
            const filters =
              typeof old === 'object' && old !== null ? (old as Record<string, unknown>) : {}
            p['shared'] = { range: filters['termId'] === 'all' ? {} : null }
            p['gradeFilters'] = {
              ...defaultGradeFilters,
              subjectId: filters['subjectId'] ?? null,
              standardId: filters['standardId'] ?? null,
              categoryId: filters['categoryId'] ?? null,
            }
            delete p['filters']
            p['behaviorFilters'] = { ...defaultBehaviorFilters, ...asRecord(p['behaviorFilters']) }
            p['contactFilters'] = { ...defaultContactFilters, ...asRecord(p['contactFilters']) }
            p['benchmarkFilters'] = {
              ...defaultBenchmarkFilters,
              ...asRecord(p['benchmarkFilters']),
            }
          }
          // Version 12 added the Schedule tab. A stored preference from before it existed
          // has nothing to say about which day the week opens on or which student it is
          // narrowed to, so both take their defaults: today, and every student.
          // Version 17 gave the calendar a second reading: what the class is doing, beside
          // when it meets. A stored preference from before it has nothing to say about
          // which of the two to open on, and the schedule is the right answer -- it is
          // what the tab was, so a teacher's calendar opens where they left it.
          if (version < 17) {
            p['calendarMode'] = 'schedule'
          }
          if (version < 12) {
            p['calendarFilters'] = { ...defaultCalendarFilters, ...asRecord(p['calendarFilters']) }
            p['calendarSpan'] = 'week'
          }
          // Version 13 let the week show the teacher's other classes behind this one. A
          // stored preference from before it has none chosen, which is the default and the
          // right answer: the week opens on one class, as it always did.
          if (version < 13) {
            p['calendarFilters'] = {
              ...defaultCalendarFilters,
              ...asRecord(p['calendarFilters']),
              alsoSections: [],
            }
          }
          // Version 14 added the Lists tab. A preference stored before it existed has
          // nothing to say about which column the grouped view shows or which shape the tab
          // opens in, so both take their defaults -- which is where a fresh install starts.
          if (version < 14) {
            p['listFilters'] = { ...defaultListFilters, ...asRecord(p['listFilters']) }
            p['listsLayout'] = 'grid'
          }
          // Version 15 let Setup remember the rail row it was left on. A preference stored
          // before it has nothing to remember, so it opens on Class -- which is where
          // Setup always opened, and where a fresh install still starts.
          if (version < 15) {
            p['setupPanel'] = 'class'
          }
          // Version 16 let a teacher set which hours the calendar grid draws. A preference
          // stored before it has said nothing for any class, and the empty map is exactly
          // that: every class goes on taking its hours from its blocks, which is what the
          // grid did before this existed.
          if (version < 16) {
            p['calendarHours'] = {}
          }
          return p as unknown as UiPrefs
        },
        // Every filter came to hold several choices at once, so a single stored id becomes
        // a list of one: a teacher who had a tab narrowed to one subject finds it narrowed
        // to that one subject still.
        //
        // Here rather than as a step in `migrate`, and with no version of its own, for two
        // reasons that point the same way. Version 16 has not shipped -- it arrived after
        // v0.9.2 -- so as far as any teacher's file is concerned this and the calendar are
        // one release. And `migrate` does not run at all when the stored version already
        // matches, which is exactly the file that needs this: one written by an unreleased
        // 16 build, holding the single ids under their old names. A filter arriving without
        // its list is not a preference that reads oddly, it is a toolbar that cannot
        // render.
        //
        // merge runs on every rehydration, after any migration, and the pass is idempotent
        // -- it acts only where an old key is actually present -- so doing it here covers
        // every stored shape at once.
        merge: (persisted, current) => ({
          ...current,
          ...(persisted as Partial<UiPrefs>),
          ...widenedFilters(persisted),
        }),
      },
    ),
  )
}
