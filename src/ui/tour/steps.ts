import type { SectionId } from '@/domain/ids'
import type { Gradebook } from '@/domain/schema'
import { isTabOn, shownTabs } from '@/domain/tabs'
import type { WayOfLooking } from './view-layout'
import { type Premium, premiumOn } from '@/premium/mode'
import { selectAssignments, selectBenchmarks, selectRoster, selectSections } from '@/store'
import type { View } from '@/store'

import type { Anchor } from './anchors'
import type { Side } from './place-card'

// A tour is a list of stops, and a stop is data rather than a component, so that a
// feature added later joins the tour by adding one object to a list in tours.ts.

export type StopId = string

// What a stop needs to be worth showing. One predicate rather than a list of required
// things, because the three questions it answers are the same question: whether this
// stop has anything to point at right now.
//
//   - whether the tour can run on the teacher's own gradebook at all,
//   - which stops are dropped when it does,
//   - and which stops are still dormant, and so worth offering when they are not.
export type StopContext = {
  gb: Gradebook
  // Whichever class the tour is about. undefined only for a gradebook with no classes,
  // which nothing offers a tour on.
  sectionId: SectionId | undefined
  premium: Premium
  // Whose gradebook is being walked. See chooseSource: a teacher whose own gradebook has
  // no marking in it yet is shown the sample class instead, and a stop about where their
  // gradebook is kept has nothing true to say about a sample that is kept nowhere.
  //
  // Defaulted where it is not given, so a caller that only asks what a gradebook can show
  // -- the offer counting unseen stops -- does not have to decide this.
  source?: TourSource
}

export type Stop = {
  // Stable forever, and never reused: this is what "already seen" is recorded against,
  // so renaming one replays it for every teacher and reusing one silences a new stop.
  id: StopId
  // Which tab must be showing. null means wherever the teacher already is, which is what
  // the opening and closing cards want.
  view: View | null
  // What to point at. A list is spotlit as the one region covering all of them, for a
  // stop about a row of controls rather than a single one; null is a card in the middle
  // of the screen with nothing spotlit.
  anchor: Anchor | readonly Anchor[] | null
  // Which way of looking at a tab the anchor is in. Five tabs have more than one and each
  // remembers which it was left in, so naming the tab is not enough: a stop pointing at
  // the spreadsheet has nothing to point at for a teacher who left the tab showing the
  // list, and one pointing at the week has nothing for a teacher who left it on the month.
  // The runner puts the tab into it and puts it back at the end.
  //
  // A string over both vocabularies rather than one union of them, because the two tabs
  // answer different questions -- 'grid' | 'list' against 'day' | 'week' | 'month' -- and
  // a single union would let a stop ask Grades for a month. view-layout.ts narrows what it
  // is given and writes nothing for a way the tab does not have, so a mismatch is ignored
  // rather than a crash; tests/ui/tour-anchors.test.tsx is what catches one.
  layout?: WayOfLooking
  // Whether this is the stop that opens its tab: the one that points at the tab's own
  // button and says what the tab is for, before the stops about its controls. One per
  // tab, which the step-list tests hold to.
  //
  // Two things read it. The question mark on a tab starts with it, and a stop raised on
  // its own by the offer is shown behind it, so that a stop about one control still
  // arrives with its tab named rather than dropping the teacher somewhere they did not
  // navigate to.
  intro?: true
  // Whether this stop is one of the one or two that say what its tab is actually for,
  // and so leads its group ahead of the toolbar above it.
  //
  // Every other stop in a group runs in the order the tab reads, which is the toolbar
  // strip and then what is under it. A teacher arriving on Grades should be told to type
  // a score before they are told about the grid/list switch, and this is the exception
  // that lets them be. Only the reading-order test reads it; the runner does not, because
  // the order it walks is the order this list is written in.
  leads?: true
  // Whether this stop belongs to the walk through the app, or is a detail that only the
  // question mark on its tab will show.
  //
  // The tour of the tabs is meant to be taken in one sitting, so it stays a tour: what
  // each tab is for, and the one or two things a teacher does on it. Everything else is
  // written as a stop too, and reached by asking about the tab it is on -- which is the
  // question the question mark actually answers, and the moment a teacher wants the
  // detail. The offer counts only the other kind, so a detail added in a later release
  // does not raise a card asking to be read.
  detail?: true
  title: string
  body: string
  prefer?: Side
  when?: (ctx: StopContext) => boolean
}

export type Tour = {
  id: string
  name: string
  stops: readonly Stop[]
}

// Which class a tour is about: the one the teacher has chosen, or the first, matching
// what the shell itself falls back to.
export function tourSection(gb: Gradebook, chosen: SectionId | null): SectionId | undefined {
  const sections = selectSections(gb)
  return (sections.find((s) => s.id === chosen) ?? sections[0])?.id
}

// The predicates the step list is written in terms of. Named, so that a stop reads as
// what it needs rather than as a traversal.

export function hasStudents({ gb, sectionId }: StopContext): boolean {
  if (sectionId === undefined) return false
  return selectRoster(gb, sectionId).some((r) => r.enrollment.status.kind === 'active')
}

export function hasAssignments({ gb, sectionId }: StopContext): boolean {
  if (sectionId === undefined) return false
  return selectAssignments(gb, sectionId, {}).length > 0
}

// Whether the spreadsheet itself is on screen. Both halves are needed: grid-view.tsx
// shows an empty state for no students and then another for no assignments, so with
// either one missing there is no grid to point at, only the notice that replaced it.
export function hasScoreGrid(ctx: StopContext): boolean {
  return hasStudents(ctx) && hasAssignments(ctx)
}

// Whether this class gives benchmarks and has one set up. The mode alone is not enough:
// with it on and nothing set up, the toolbar has no key and no picker, only the offer to
// add the first one.
export function hasBenchmarks({ gb, sectionId }: StopContext): boolean {
  if (sectionId === undefined) return false
  if (!isTabOn(gb.sections[sectionId], 'benchmarks')) return false
  return selectBenchmarks(gb, sectionId, {}).length > 0
}

// Whether there is a choice of benchmark to make. With one set up there is no picker in
// the toolbar to point at, only the one test's own name.
export function hasSeveralBenchmarks({ gb, sectionId }: StopContext): boolean {
  if (sectionId === undefined) return false
  if (!isTabOn(gb.sections[sectionId], 'benchmarks')) return false
  return selectBenchmarks(gb, sectionId, {}).length > 1
}

// Whether this class logs behaviors and has students to log them against.
//
// The grid is what the stop points at, and with no roster the tab shows the notice that
// replaced it instead. Unlike benchmarks, an empty name list is fine: the grid is there
// and the stop is about what the grid is for.
export function hasBehaviors(ctx: StopContext): boolean {
  const { gb, sectionId } = ctx
  if (sectionId === undefined) return false
  if (!isTabOn(gb.sections[sectionId], 'behaviors')) return false
  return hasStudents(ctx)
}

// Whether this class logs contacts and has students to log them against. hasBehaviors's
// rule, and for its reason: the grid is what the stop points at, and an empty method list
// is fine because the class is given a starter one the moment the tab is turned on.
export function hasContacts(ctx: StopContext): boolean {
  const { gb, sectionId } = ctx
  if (sectionId === undefined) return false
  if (!isTabOn(gb.sections[sectionId], 'contacts')) return false
  return hasStudents(ctx)
}

// Whether the Schedule tab has a week to point at.
//
// A block as well as the tab being on, which is stricter than the other three need to be:
// the stops are about the three tracks in a day column, and a class whose teacher has
// turned the tab on but drawn nothing has an empty-state button where the grid would be.
// A stop pointing at that is a spotlight over nothing.
//
// Which is also what makes these stops arrive at the right moment rather than at the
// wrong one: a teacher meets them the first time they open a week they have built, not in
// September in front of an empty one. See the note on `when` in tours.ts.
export function hasSchedule(ctx: StopContext): boolean {
  const { gb, sectionId } = ctx
  if (sectionId === undefined) return false
  if (!isTabOn(gb.sections[sectionId], 'calendar')) return false
  const hasBlocks = Object.values(gb.timeBlocks).some((b) => b.sectionId === sectionId)
  return hasBlocks && hasStudents(ctx)
}

// The columns a class keeps for itself, which needs a column to point at: a stop offered in
// front of an empty tab would be explaining a screen that says nothing, and hasSchedule
// above makes the same judgement about a week nobody has built.
export function hasLists(ctx: StopContext): boolean {
  const { gb, sectionId } = ctx
  if (sectionId === undefined) return false
  if (!isTabOn(gb.sections[sectionId], 'lists')) return false
  const hasColumns = Object.values(gb.lists).some((l) => l.sectionId === sectionId)
  return hasColumns && hasStudents(ctx)
}

// The stop about the grouped view, which only means anything for a column whose answers are
// a fixed set: a number or a date column reads as a sorted row per student, and dragging a
// name between groups is not a thing it offers.
export function hasGroupableList(ctx: StopContext): boolean {
  const { gb, sectionId } = ctx
  if (!hasLists(ctx)) return false
  return Object.values(gb.lists).some(
    (l) => l.sectionId === sectionId && (l.input.kind === 'check' || l.input.kind === 'choose'),
  )
}

// The one stop that is about the rail of students who are out of class, which a class may
// have a week without: a teacher with no pull-outs has an empty rail and nothing to be
// told about it.
export function hasPullouts(ctx: StopContext): boolean {
  const { gb, sectionId } = ctx
  if (!hasSchedule(ctx)) return false
  return Object.values(gb.timeBlocks).some(
    (b) => b.sectionId === sectionId && b.audience.kind === 'theseStudents' && b.place === 'away',
  )
}

// Whether Trends has more than one thing to read back. The switch at the top of the tab
// is drawn only for a class that logs benchmarks or behaviors as well as grades.
export function hasOtherTrendSources({ gb, sectionId }: StopContext): boolean {
  if (sectionId === undefined) return false
  const section = gb.sections[sectionId]
  if (section === undefined) return false
  return isTabOn(section, 'benchmarks') || isTabOn(section, 'behaviors')
}

export function isPaid({ premium }: StopContext): boolean {
  return premiumOn(premium)
}

// The views a stop may name for this class: the tabs its bar is drawing, and the two
// views that are not tabs at all. Settings is reached from its own button and is there
// for every class, which is why this is not simply the bar.
function shownViews(ctx: StopContext): Set<View> {
  const section = ctx.sectionId === undefined ? undefined : ctx.gb.sections[ctx.sectionId]
  return new Set<View>([...shownTabs(section), 'settings', 'newClass'])
}

// The stops that have something to point at, in order. A stop with no predicate always
// does.
//
// A stop on a tab the class is not drawing is dropped here, centrally, rather than by a
// predicate on each of the sixty-odd stops. The two are different questions: `when` asks
// whether a stop has anything to point at inside a tab -- a benchmark actually set up, a
// week actually drawn -- while whether the tab is in the bar at all is true of every stop
// on it at once, and a rule that has to be remembered sixty times is a rule that will be
// forgotten on the sixty-first.
//
// It also closes a hole that opened the moment a teacher could switch any tab off. The
// runner sets the view a stop names and then hunts its anchor for a hundred and twenty
// frames; with the tab not drawn it would find nothing, warn, and show a card claiming to
// point at a button that is not on the screen.
//
// The five `hasBehaviors`-style predicates still check their tab, which now overlaps this.
// They are left alone: each is also load-bearing on the data axis -- a roster, a drawn
// week, a column -- and cutting the tab check out of them would leave each one saying less
// than its name claims.
export function satisfiableStops(tour: Tour, ctx: StopContext): Stop[] {
  const shown = shownViews(ctx)
  return tour.stops.filter(
    (s) => (s.view === null || shown.has(s.view)) && (s.when === undefined || s.when(ctx)),
  )
}

// The walk through the app, without the details that only a tab asked about by name
// shows.
export function walkingStops(tour: Tour, ctx: StopContext): Stop[] {
  return satisfiableStops(tour, ctx).filter((s) => s.detail !== true)
}

// The stops worth offering: ones that can be shown now, that belong to the walk rather
// than to a tab's own details, and that the teacher has neither been shown nor waved
// away.
//
// Satisfiability is checked here and not only when a tour runs, which is what keeps the
// offer quiet about a stop that cannot be shown yet. A stop about benchmarks sits
// dormant until the teacher first sets one up, and then surfaces once, rather than being
// spent against an empty screen or nagging in the meantime.
export function unseenStops(
  tour: Tour,
  ctx: StopContext,
  seen: readonly string[],
  declined: readonly string[],
): Stop[] {
  return walkingStops(tour, ctx).filter((s) => !seen.includes(s.id) && !declined.includes(s.id))
}

// The stop that opens a tab, if the tour has one.
export function introFor(tour: Tour, view: View | null): Stop | undefined {
  if (view === null) return undefined
  return tour.stops.find((s) => s.intro === true && s.view === view)
}

// The given stops, each behind the stop that opens its tab, in the tour's own order.
//
// What this is for is the offer: a single stop raised on its own by a feature being
// turned on, or by a release adding one, points at a control on a tab the teacher is not
// looking at. Shown alone it is a jump to a stranger's screen. Shown behind the stop that
// says what the tab is, it reads.
//
// The opening stop may well have been read before, and is shown again anyway. Nothing is
// lost by re-reading one sentence, where the alternative is a stop with no context.
export function withTabIntros(tour: Tour, stops: readonly Stop[]): Stop[] {
  const wanted = new Set(stops.map((s) => s.id))
  for (const stop of stops) {
    const intro = introFor(tour, stop.view)
    if (intro !== undefined) wanted.add(intro.id)
  }
  return tour.stops.filter((s) => wanted.has(s.id))
}

// Which gradebook a tour should run on.
//
// The teacher's own, wherever it has anything to show, because their class is more use to
// them than somebody else's. A gradebook with no spreadsheet to point at is one the
// wizard has only just created, and that is the case the sample class exists for.
//
// All or nothing per run on purpose: showing four stops on their class and then jumping
// to Room 14 for the fifth and back again would be harder to follow than either source
// on its own.
//
// This decides the walk through the whole app, where "anything to show" is the
// spreadsheet: a gradebook with none is one the wizard has only just made.
//
// The question mark on a single tab does not come through here. One tab is one source
// either way, so there is nothing to swap mid-run, and that question is answered by
// whether that tab has anything of the teacher's own to point at -- see start() in
// tour-context. Asking about Contacts on a gradebook with a full address book and no
// assignments used to be answered with Room 14's.
export type TourSource = 'ownGradebook' | 'sampleClass'

export function chooseSource(ctx: StopContext): TourSource {
  return hasScoreGrid(ctx) ? 'ownGradebook' : 'sampleClass'
}

// Whether the tour is walking the teacher's own gradebook rather than the sample class.
//
// What Settings is gated on. That screen is about where this teacher's gradebook is kept,
// what is backing it up and what it is called -- and the sample class is held in memory,
// kept nowhere and backed up never, so on it those stops ring an empty list and a row of
// switches that are off because there is nothing to switch on.
export function isOwnGradebook({ source }: StopContext): boolean {
  return source !== 'sampleClass'
}
