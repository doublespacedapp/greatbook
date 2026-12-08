import {
  type CalendarDate,
  type TimeOfDay,
  isWeekend,
  minutesBetween,
  mondayOf,
  minutesOf,
  weekdayOf,
  shiftDays,
  type DateRange,
} from '../dates'
import { dayPlanKey, serviceMinutesKey } from '../ids'
import type { AdultId, SectionId, PulloutId, StudentId, SubjectId, TimeBlockId } from '../ids'
import type {
  BlockRepeat,
  BlockTopic,
  BlockWhen,
  DayPlan,
  Gradebook,
  Pullout,
  Rotation,
  Term,
  TimeBlock,
} from '../schema'

// What a class is doing on one date, worked out once.
//
// Every screen, every printout and every total reads through scheduleForDay, so the rules
// that turn a repeating week plus a pile of exceptions into a concrete day are written
// here and nowhere else. A week is this function over five dates rather than a second
// resolver, which is the shape day-columns already established for the other grids.

// A stretch of clock time. Minutes since midnight, because that is what overlapping and
// sorting are done in, and a TimeOfDay cannot be subtracted.
export type Interval = { readonly from: number; readonly to: number }

export type ScheduledBlock = {
  readonly blockId: TimeBlockId
  readonly start: TimeOfDay
  readonly end: TimeOfDay
  readonly minutes: number
  // Already resolved to what goes on the screen, so that no renderer looks a subject up
  // for itself and no two of them disagree about what a block is called.
  readonly title: string
  readonly topic: BlockTopic
  readonly place: 'here' | 'away'
  // Where the class's own teacher is. The second half of who is there, and independent of
  // the place: recess is the class away with them, a specialist period is the class away
  // without them, and an aide covering the room is the class here without them.
  readonly teacher: 'withThem' | 'notWithThem'
  // Whether Plan draws it. Settled here, missing read as in, so no screen has to know that
  // the row's field is optional.
  readonly planner: 'include' | 'leaveOut'
  // The other adults on it, resolved here for the reason the title and the student names
  // are: a renderer that looked the class's list up for itself would be a second place for
  // a renamed adult to be missed. Ids that no longer resolve are dropped rather than drawn
  // as a gap, which is what a block outliving an adult who left looks like.
  readonly adults: readonly {
    readonly id: AdultId
    readonly name: string
    readonly symbol?: string
    readonly color?: string
  }[]
  // The emoji the block is drawn with: the subject's, or the activity's where the block has
  // no subject. Resolved here for the same reason, and the subject first for the reason
  // colorOf takes it first -- a week is read down its subjects.
  readonly symbol?: string
  // The names as well as the ids, for the reason the title is resolved here: the rail is
  // narrow and what goes in it is "Maya, Theo", so a renderer that looked the roster up
  // for itself would be a second place for a preferred name to be missed.
  readonly who:
    | { readonly kind: 'wholeClass' }
    // No children on it at all: the teacher's own time. See BlockAudience.
    | { readonly kind: 'nobody' }
    | {
        readonly kind: 'theseStudents'
        readonly students: readonly StudentId[]
        readonly names: readonly string[]
      }
  readonly note?: string
  readonly color?: string
  // How many weeks or months apart it comes round, where that is more than one. The views
  // mark it, so that a week in front of a teacher does not read as the whole truth when it
  // is not: a biweekly lesson drawn exactly like a weekly one is the one thing about
  // recurrence a teacher cannot see.
  //
  // Only the periodic case, and carrying the number rather than a flag. A flag covered
  // this and a one-off together, which put a repeat mark on the block that repeats least
  // -- an assembly happening once was marked and Writing every day was not, which is the
  // sense of it backwards. A one-off is marked nowhere: it is on the day the teacher put
  // it, and the panel says "Just once".
  readonly comesRound?: { readonly every: number; readonly unit: 'weeks' | 'months' }
}

// Why the day looks the way it does.
//
// Read rather than re-derived: a screen showing an empty day has three different sentences
// to say depending on which of these it is, and working that out a second time in the
// interface is how two screens come to disagree about the same Tuesday.
export type DaySource =
  | { readonly kind: 'nothingSetUp' }
  | { readonly kind: 'closed' }
  | {
      readonly kind: 'usual'
      // What the rotation calls this day. Empty for a class on an ordinary week, which
      // has no name for a day beyond the weekday every view already prints.
      readonly cycleName: string
    }

export type ScheduledDay = {
  readonly sectionId: SectionId
  readonly date: CalendarDate
  readonly source: DaySource
  // What a block drawn on this day would repeat on, and undefined where none can be: a
  // weekend under a rotation, or a date before the rotation is pinned.
  //
  // On the day rather than inside the `usual` source, which is where it started and was
  // wrong: a class with no blocks at all resolves to nothingSetUp, so the answer was
  // missing for exactly the day a teacher adds their first block on. The panel opened with
  // no day ticked and Add block grayed out, which made a new class's schedule impossible
  // to begin from the toolbar -- the one button its empty state offers.
  //
  // "Where would a block go" is a question about the column, not about why the column
  // looks the way it does, so it belongs here and is always answered.
  readonly drawsAs: BlockRepeat | undefined
  readonly note?: string
  // The main column: what the whole class is doing, whether it is in the room or not.
  readonly classBlocks: readonly ScheduledBlock[]
  // The side rail: some students, away.
  readonly outBlocks: readonly ScheduledBlock[]
  // Some students, in the room. A group on the rug, or a therapist who comes in.
  readonly groupBlocks: readonly ScheduledBlock[]
  // No students at all: the teacher's own time. Never counted as time this class got --
  // see where it is split out.
  readonly ownBlocks: readonly ScheduledBlock[]
  // The stretches in which no enrolled student is out of class.
  readonly allInClass: readonly Interval[]
  // What the teacher's other classes are doing at the same time, where they asked to see
  // it. Drawn behind this class's own blocks and read-only.
  //
  // Kept apart from classBlocks rather than merged into them, and that is the whole of why
  // this was safe to add: every figure this file produces -- all in class, minutes by
  // subject, minutes a student misses -- reads the lists above and cannot see this one. A
  // week that showed five classes at once must not report five classes' minutes as one
  // class's.
  readonly elsewhere: readonly ElsewhereBlock[]
}

// A block belonging to another of the teacher's classes.
//
// It carries the class's name because that is the only thing that makes it legible: five
// unlabeled blocks at five different times are a week nobody can read. Not a
// ScheduledBlock, on purpose -- it holds no students, no topic and no minutes, because
// nothing may count it and a shape that could be counted would eventually be.
export type ElsewhereBlock = {
  readonly blockId: TimeBlockId
  readonly sectionId: SectionId
  readonly className: string
  readonly start: TimeOfDay
  readonly end: TimeOfDay
  readonly title: string
  readonly color?: string
}

// ------------------------------------------------------------ the rotation, and the day

// The class's rotation, if it runs one.
//
// A class has at most one, and having none is how an ordinary week is said: there is no
// "weekly" answer to give, because a block on Mondays already says Mondays. So this is a
// lookup rather than the "which of several schedules covers this date" question it
// replaced, and the tie-break rule that question needed -- latest start, then sortOrder,
// then id -- is gone with it.
export function rotationFor(gb: Gradebook, sectionId: SectionId): Rotation | undefined {
  return (
    Object.values(gb.rotations)
      .filter((r) => r.sectionId === sectionId)
      // By id, and only so that a document which somehow holds two answers the same way
      // every time. A rotation carries no sortOrder because a class has one and there is no
      // list for a teacher to arrange.
      .sort((a, b) => (a.id < b.id ? -1 : 1))[0]
  )
}

export function dayPlanOn(
  gb: Gradebook,
  sectionId: SectionId,
  date: CalendarDate,
): DayPlan | undefined {
  return gb.dayPlans[dayPlanKey(sectionId, date)]
}

// Whether the school was open, which is the only thing that stops the rotation.
function schoolWasClosed(gb: Gradebook, sectionId: SectionId, date: CalendarDate): boolean {
  return dayPlanOn(gb, sectionId, date)?.shape.kind === 'closed'
}

// Which day of the rotation a date is.
//
// The rule, and it is only written here:
//
// 1. The anchors are the rotation's own, plus every day the teacher has moved the rotation
//    on. The latest anchor at or before the date is the one that counts. That is what makes
//    a one-off shift -- "the assembly ate Thursday, so today is A again" -- correct every
//    day after it rather than relabelling one square and leaving the year to fix by hand.
//
// 2. Count school days from there. Weekends are skipped, and so is every day the school was
//    closed, which is the whole reason schools number their cycles instead of using
//    weekdays: a snow day must not consume a Day 3. A day the class was not meeting while
//    the school was open is *not* skipped -- the school ran, so the rotation moved on.
//
// Undefined for a weekend, and for a date before the first anchor: there is nothing to
// count from, and guessing backwards would put a cycle day on a date the teacher has said
// nothing about.
export function cycleDayFor(
  gb: Gradebook,
  sectionId: SectionId,
  rotation: Rotation,
  date: CalendarDate,
): number | undefined {
  // A weekend is not a day of the cycle. The count below already steps over weekends, so
  // answering with one here contradicted the same function's own arithmetic -- and it was
  // not only a label: the slot it returned for a Saturday was a real one, so the blocks
  // of whichever day the rotation had reached resolved onto it and a teacher opening
  // Saturday was shown a full day of classes.
  if (isWeekend(date)) return undefined
  const { dayCount, anchorDate, anchorDay } = rotation

  const shifts = Object.values(gb.dayPlans)
    .filter((d) => d.sectionId === sectionId && d.cycleDay !== undefined && d.date <= date)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
  const shift = shifts[0]

  const from = shift !== undefined && shift.date >= anchorDate ? shift.date : anchorDate
  const startsOn = shift !== undefined && shift.date >= anchorDate ? shift.cycleDay : anchorDay
  if (date < from || startsOn === undefined) return undefined

  let schoolDays = 0
  const cursor = new Date(`${from}T00:00:00Z`)
  const last = new Date(`${date}T00:00:00Z`)
  while (cursor.getTime() < last.getTime()) {
    cursor.setUTCDate(cursor.getUTCDate() + 1)
    const on = cursor.toISOString().slice(0, 10) as CalendarDate
    if (isWeekend(on) || schoolWasClosed(gb, sectionId, on)) continue
    schoolDays += 1
  }
  return (startsOn + schoolDays) % dayCount
}

// What the teacher calls the day of the rotation, falling back to its number so that a
// half-named rotation still reads rather than showing a blank column head.
function slotName(rotation: Rotation, slot: number): string {
  return rotation.dayNames[slot] ?? String(slot + 1)
}

// Whether a repeating block falls on a date.
//
// The whole of recurrence, in one place. Three questions in order, because the cheap ones
// rule out most blocks before the rotation has to be counted:
//
//   the window   on or after `from`, on or before `until`, and not a date in `except`
//   the pattern  the weekday is one of its days, or the rotation has reached its cycle day
//   the rhythm   for every-other-week, whole weeks from the week `from` is in
function fallsOn(
  gb: Gradebook,
  sectionId: SectionId,
  rotation: Rotation | undefined,
  when: BlockWhen,
  date: CalendarDate,
): boolean {
  if (date < when.from) return false
  if (when.until !== undefined && date > when.until) return false
  if (when.except.includes(date)) return false

  switch (when.repeats.kind) {
    case 'once':
      return date === when.from
    case 'cycleDay': {
      // A block on a cycle day in a class with no rotation falls nowhere. Left behind
      // rather than refused: a teacher who turns the rotation off has a week to rebuild
      // and should not be stopped from opening their gradebook to do it.
      if (rotation === undefined) return false
      return cycleDayFor(gb, sectionId, rotation, date) === when.repeats.slot
    }
    case 'weekdays': {
      const { days, every, unit } = when.repeats
      if (!days.includes(weekdayOf(date))) return false
      if (unit === 'months') {
        // The same place in the month, so a block that began on the second Monday is the
        // second Monday of every month after. A month with no fifth Monday simply has no
        // occurrence, which is what a teacher who picked a fifth Monday would expect.
        if (weekOfMonth(date) !== weekOfMonth(when.from)) return false
        const months = monthsBetween(when.from, date)
        if (months < 0) return false
        if (every <= 1) return true
        return turnsTo(gb, sectionId, every, months, (n) => sameWeekdayInMonth(when.from, n))
      }
      // Every week: every matching weekday, and nothing to count.
      if (every <= 1) return true
      // Every second, third or fourth: counted over the block's own turns, because a
      // closure must not spend one. See turnsTo.
      return turnsTo(gb, sectionId, every, weeksApart(when.from, date), (n) =>
        shiftDays(when.from, n * 7),
      )
    }
  }
}

// Whether a periodic block has its turn on a date.
//
// The rule is the cycle's rule, and for the same reason: a closure does not spend a turn.
// A biweekly band lesson that fell on a snow day is a lesson the teacher still owes, so
// the turn passes to the next Wednesday and every lesson after it moves with it -- which is
// what a teacher means when they say the rhythm shifted. Getting this wrong loses one
// lesson a year silently, and the loss is invisible on every screen.
//
// Two kinds of missing day, told apart exactly as cycleDayFor tells them apart:
//
//   closed       the school was shut, so the turn is not spent and passes on
//   except       the school ran and this lesson did not, so the turn is spent -- whether
//                that is one block a teacher canceled or every block on a field trip day.
//                "Skip it" writes it, and moving the rhythm on is the other answer
//                dropOccurrence offers
//
// There was a third, a day shape saying the class was not meeting, and its rule was this
// one: the turn is spent. That is what made it a shorthand rather than a kind of day, and
// why taking it out left the rule simpler instead of poorer -- a date the school ran on
// spends its turn, and only a closure does not.
//
// Walked rather than divided, because a turn that has moved has moved every turn after it
// and no arithmetic over the calendar can see that. The walk is over this block's own
// candidate days since it started -- about forty for a biweekly block over a year -- and
// the selectors memoize by gradebook, the same bargain cycleDayFor makes.
function turnsTo(
  gb: Gradebook,
  sectionId: SectionId,
  every: number,
  wanted: number,
  // The date this block's candidate falls on in a given period, counted from the one it
  // started in. Undefined where the period has no such day: a month with no fifth Monday.
  candidateAt: (period: number) => CalendarDate | undefined,
): boolean {
  let turn = 0
  for (let period = 0; period < wanted; period += 1) {
    const itsTurn = turn % every === 0
    const on = candidateAt(period)
    if (on === undefined) continue
    // A turn nobody could take is a turn still owed, so it is not counted and the next
    // candidate takes it. Every other period counts, closed or not: shutting the school on
    // an off week has nothing to do with this block.
    if (itsTurn && schoolWasClosed(gb, sectionId, on)) continue
    turn += 1
  }
  return turn % every === 0
}

// Whole weeks between two dates, counted from the Monday of each week so that every day
// of one week gives the same answer. Counted in weeks rather than days because a block
// that fell on the wrong side of a Sunday would otherwise land in both weeks or neither.
function weeksApart(from: CalendarDate, to: CalendarDate): number {
  return Math.floor((mondayIndexOf(to) - mondayIndexOf(from)) / 7)
}

// The same numbered weekday of the month a number of months on: the second Monday of
// September becomes the second Monday of October. Undefined where the month has no such
// day, which is what makes a fifth Monday simply not occur in some months.
function sameWeekdayInMonth(from: CalendarDate, months: number): CalendarDate | undefined {
  const nth = weekOfMonth(from)
  const weekday = weekdayOf(from)
  const year = Number(from.slice(0, 4))
  const month = Number(from.slice(5, 7)) - 1 + months
  const first = new Date(Date.UTC(year, month, 1))
  // Forward to the first such weekday, then on by whole weeks to the one wanted.
  const step = (weekday - first.getUTCDay() + 7) % 7
  first.setUTCDate(1 + step + (nth - 1) * 7)
  if (first.getUTCMonth() !== ((month % 12) + 12) % 12) return undefined
  return first.toISOString().slice(0, 10) as CalendarDate
}

// What a block drawn on this day's column should repeat on, which is the one thing the
// interface needs from the resolver that is not about what is already there.
//
// It replaces the slot the old model carried. A drag on a Tuesday column means "Tuesdays"
// in a class on an ordinary week and "day C" in one on a rotation, and deciding that here
// is what keeps the two out of the grid. Undefined for a column no block can be drawn on:
// a weekend under a rotation, or a date before the rotation is pinned.
function drawnHere(
  rotation: Rotation | undefined,
  cycleDay: number | undefined,
  date: CalendarDate,
): BlockRepeat | undefined {
  if (rotation === undefined)
    return { kind: 'weekdays', days: [weekdayOf(date)], every: 1, unit: 'weeks' }
  if (cycleDay === undefined) return undefined
  return { kind: 'cycleDay', slot: cycleDay }
}

// Which occurrence of its weekday a date is within its month: the 1st Monday, the 3rd
// Friday. Not the week of the calendar, which would shift with whichever day the month
// happens to begin on.
//
// Exported for the sentence in the editor that says what "every month" will mean. The
// sentence exists so that a teacher never has to guess the rule, which it cannot do if it
// is worked out by its own copy of it.
export function weekOfMonth(date: CalendarDate): number {
  return Math.floor((Number(date.slice(8, 10)) - 1) / 7) + 1
}

// Whole months from one date to another, which may be negative.
function monthsBetween(from: CalendarDate, to: CalendarDate): number {
  const years = Number(to.slice(0, 4)) - Number(from.slice(0, 4))
  return years * 12 + (Number(to.slice(5, 7)) - Number(from.slice(5, 7)))
}

// The Monday of a date's week, as whole days since the epoch. A number rather than a date
// because the only thing asked of it is the difference between two of them.
//
// Named apart from mondayOf in ../dates, which answers the same question as a date. Both are
// wanted here -- this one to count weeks apart, that one to group dates into weeks -- and one
// name for two return types is a name that will be reached for wrongly.
function mondayIndexOf(date: CalendarDate): number {
  const days = Math.floor(new Date(`${date}T00:00:00Z`).getTime() / 86400000)
  // weekdayOf counts from Sunday, and the school week starts on Monday, so a Sunday
  // belongs to the week just finished.
  const weekday = weekdayOf(date)
  return days - (weekday === 0 ? 6 : weekday - 1)
}

// ---------------------------------------------------------------------------- the day

// A year of school days, at most a handful of classes, and the one or two sets of other
// classes a teacher has asked to see beside them. Sized so that no single pass can reach
// it: what eviction drops is a range the teacher has moved away from.
//
// Capped at all for the reason memoizeByGradebook is capped. Undo history holds two hundred
// past documents, and the WeakMap alone would let every one of them go on holding a year of
// answers.
const DAYS_CACHED = 4096
const daysByGradebook = new WeakMap<Gradebook, Map<string, ScheduledDay>>()

// What one class is doing on one date: the leaf every schedule screen, every printout and
// every total ends at.
//
// Cached against the document. A gradebook is immutable, so a version that has not been
// replaced cannot have changed, which makes its identity a safe key -- the same reason
// query.ts caches the three leaves underneath the grids.
//
// Cached because a range asks this once per school day and the trends tab asks for the same
// range three times over: once for minutes by topic, once for service weeks, once for
// minutes missed. Resolving a day is not cheap -- it walks the class's blocks, every
// enrollment in the book, and the rotation back to its anchor a day at a time -- so a year
// on that tab was three years of that work. Two comments already said this was memoized
// here; now it is.
export function scheduleForDay(
  gb: Gradebook,
  sectionId: SectionId,
  date: CalendarDate,
  // The teacher's other classes, where they have asked to see them. Optional, so every
  // existing caller -- the totals, the printouts, the minutes a student misses -- goes on
  // asking about one class and cannot accidentally be handed five.
  alsoSections: readonly SectionId[] = [],
): ScheduledDay {
  let byKey = daysByGradebook.get(gb)
  if (byKey === undefined) {
    byKey = new Map()
    daysByGradebook.set(gb, byKey)
  }
  // The other classes in the order they were given, which is the order every caller builds
  // them in. Sorting here would only hide a caller that had started handing them over two
  // ways, and the answer is the same either way.
  const key = `${sectionId}|${date}|${alsoSections.join(',')}`
  const hit = byKey.get(key)
  if (hit !== undefined) return hit
  const day = resolveDay(gb, sectionId, date, alsoSections)
  // A Map keeps insertion order, so the first key is the oldest.
  if (byKey.size >= DAYS_CACHED) {
    const oldest = byKey.keys().next()
    if (!oldest.done) byKey.delete(oldest.value)
  }
  byKey.set(key, day)
  return day
}

// Every field of a ScheduledDay is readonly, down through the block arrays, which is what
// makes handing the same object to every caller safe.
function resolveDay(
  gb: Gradebook,
  sectionId: SectionId,
  date: CalendarDate,
  alsoSections: readonly SectionId[],
): ScheduledDay {
  const plan = dayPlanOn(gb, sectionId, date)
  const note = plan?.note === undefined || plan.note === '' ? undefined : plan.note
  const elsewhere = elsewhereOn(gb, sectionId, alsoSections, date)

  const rotation = rotationFor(gb, sectionId)
  const cycleDay = rotation === undefined ? undefined : cycleDayFor(gb, sectionId, rotation, date)
  // What the rotation calls this day.
  const cycleName =
    rotation === undefined || cycleDay === undefined ? '' : slotName(rotation, cycleDay)
  // Worked out before any of the early returns below, because the day a teacher most needs
  // it for is the emptiest one there is: a class with no blocks at all. See drawsAs.
  const drawsAs = drawnHere(rotation, cycleDay, date)

  const empty = (source: DaySource): ScheduledDay => ({
    sectionId,
    date,
    source,
    drawsAs,
    ...(note === undefined ? {} : { note }),
    classBlocks: [],
    outBlocks: [],
    groupBlocks: [],
    ownBlocks: [],
    allInClass: [],
    elsewhere,
  })

  // The one shape that empties a date. A class that is not meeting on a day the school ran
  // says so by having no blocks on it, which is the same thing said by the rows that decide
  // everything else about the date.
  if (plan?.shape.kind === 'closed') return empty({ kind: 'closed' })

  // Nothing at all rather than an empty week, because the two get different sentences: a
  // class whose teacher has never opened the tab is offered a way to start, and a Saturday
  // is told it is not a school day. There is no schedule left to be missing and no day
  // that holds its own blocks, so having no blocks is the only way to have nothing set up.
  const mine = Object.values(gb.timeBlocks).filter((b) => b.sectionId === sectionId)
  if (mine.length === 0) return empty({ kind: 'nothingSetUp' })
  const source: DaySource = { kind: 'usual', cycleName }
  const rows = mine.filter((b) => fallsOn(gb, sectionId, rotation, b.when, date))

  const enrolled = studentsHereOn(gb, sectionId, date)
  const resolved = rows
    .map((row) => resolveBlock(gb, row, enrolled))
    .filter((b): b is ScheduledBlock => b !== undefined)
    .sort((a, b) => minutesOf(a.start) - minutesOf(b.start) || minutesOf(a.end) - minutesOf(b.end))

  const classBlocks = resolved.filter((b) => b.who.kind === 'wholeClass')
  const outBlocks = resolved.filter((b) => b.who.kind === 'theseStudents' && b.place === 'away')
  const groupBlocks = resolved.filter((b) => b.who.kind === 'theseStudents' && b.place === 'here')
  // The teacher's own time: a prep period, a staff meeting, PD. A list of its own rather
  // than a fourth kind of class block, and that is the whole reason it is separate.
  //
  // Everything downstream of classBlocks is a claim about what this class got -- minutes by
  // subject, the all-in-class track, the totals a teacher takes to a meeting -- and a prep
  // period is none of those. Folded in with the class's blocks it would count as time the
  // children had, which is the thing the third audience exists to stop. Left out of that
  // list, every one of those figures is correct without a clause of its own.
  const ownBlocks = resolved.filter((b) => b.who.kind === 'nobody')

  return {
    sectionId,
    date,
    source,
    drawsAs,
    ...(note === undefined ? {} : { note }),
    classBlocks,
    outBlocks,
    groupBlocks,
    ownBlocks,
    allInClass: allInClassFor(classBlocks, outBlocks),
    elsewhere,
  }
}

// What the teacher's other classes are doing on a date.
//
// Each one resolved through scheduleForDay, so another class's week obeys every rule this
// one does -- its own rotation, its own days off, its own recurrence. Asking it for one
// class at a time rather than reimplementing a cross-class query is what keeps there being
// one resolver.
//
// Only the whole-class blocks. A pull-out in another class names children in that class,
// and a teacher looking at their own Tuesday has no business reading another class's
// out-of-class rail off this screen -- see the privacy note in the plan.
function elsewhereOn(
  gb: Gradebook,
  sectionId: SectionId,
  alsoSections: readonly SectionId[],
  date: CalendarDate,
): ElsewhereBlock[] {
  const out: ElsewhereBlock[] = []
  for (const other of alsoSections) {
    // The class in view is skipped however it arrives in the list, so a week can never
    // draw its own blocks twice. A class that has since been removed is skipped too: a
    // preference holding a stale id is ordinary, and every other one filters here.
    if (other === sectionId) continue
    const section = gb.sections[other]
    if (section === undefined) continue
    const day = scheduleForDay(gb, other, date)
    for (const block of day.classBlocks) {
      out.push({
        blockId: block.blockId,
        sectionId: other,
        className: section.name,
        start: block.start,
        end: block.end,
        title: block.title,
        ...(block.color === undefined ? {} : { color: block.color }),
      })
    }
  }
  return out.sort((a, b) => minutesOf(a.start) - minutesOf(b.start))
}

// Who is on the roster on a date, which the rail and the totals both need.
//
// Load-bearing rather than tidiness: a student who left in October still has last term's
// speech block on the week, and counting them would carve a permanent hole in the rail for
// a child who is not there.
function studentsHereOn(gb: Gradebook, sectionId: SectionId, date: CalendarDate): Set<string> {
  const here = new Set<string>()
  for (const e of Object.values(gb.enrollments)) {
    if (e.sectionId !== sectionId) continue
    if (e.status.kind !== 'active' && e.status.date <= date) continue
    if (e.startDate !== undefined && date < e.startDate) continue
    here.add(e.studentId)
  }
  return here
}

// A row turned into what a screen draws, or nothing where it names nobody who is here.
function resolveBlock(
  gb: Gradebook,
  row: TimeBlock,
  enrolled: Set<string>,
): ScheduledBlock | undefined {
  const students =
    row.audience.kind === 'theseStudents'
      ? row.audience.studentIds.filter((id) => enrolled.has(id))
      : undefined
  // A block whose students have all left the class is drawn nowhere and counted in
  // nothing. Dropped here rather than refused by the schema, so that taking a student off
  // a roster is never a gradebook that will not open.
  if (students?.length === 0) return undefined

  const color = colorOf(gb, row)
  const comesRound = comesRoundOf(row)
  const symbol = symbolOf(gb, row)
  return {
    blockId: row.id,
    start: row.start,
    end: row.end,
    minutes: Math.max(0, minutesBetween(row.start, row.end)),
    title: titleOf(gb, row.topic),
    topic: row.topic,
    place: row.place,
    teacher: row.teacher,
    planner: row.planner ?? 'include',
    // An adult the class no longer keeps is left out rather than drawn as a blank, the way
    // an unenrolled child is dropped from the names above. A block that names nobody who
    // still exists is still the block: it is drawn, with one fewer line under it.
    adults: row.adultIds.flatMap((id) => {
      const adult = gb.adults[id]
      if (adult === undefined) return []
      return [
        {
          id: adult.id,
          name: adult.name,
          ...(adult.symbol === undefined ? {} : { symbol: adult.symbol }),
          ...(adult.color === undefined ? {} : { color: adult.color }),
        },
      ]
    }),
    ...(symbol === undefined ? {} : { symbol }),
    who:
      row.audience.kind === 'nobody'
        ? { kind: 'nobody' }
        : students === undefined
          ? { kind: 'wholeClass' }
          : {
              kind: 'theseStudents',
              students,
              names: students.map((id) => nameOf(gb, id)),
            },
    ...(row.note === undefined || row.note === '' ? {} : { note: row.note }),
    ...(color === undefined ? {} : { color }),
    ...(comesRound === undefined ? {} : { comesRound }),
  }
}

// How far apart a block's turns are, where that is more than one of anything.
//
// Undefined for everything else, and each of those for a reason. Every week needs no mark
// because it is what a week looks like. A one-off is on the day the teacher put it, and a
// repeat mark on the one block that never repeats is the sense of it backwards. A cycle day
// is normal for a class that rotates and the column headings already name it -- marking
// those would mark every block a secondary teacher has.
function comesRoundOf(row: TimeBlock): ScheduledBlock['comesRound'] {
  const { repeats } = row.when
  if (repeats.kind !== 'weekdays' || repeats.every <= 1) return undefined
  return { every: repeats.every, unit: repeats.unit }
}

// The name a block prints, which is the first name alone.
//
// The rail is about seventy pixels wide and a block often names three students, so a full
// name would be three truncated ones. Within a class first names are almost always enough,
// and the preferred name is honored where there is one -- which is the reason this goes
// through firstLast's own source rather than reading firstName off the row.
function nameOf(gb: Gradebook, studentId: StudentId): string {
  const student = gb.students[studentId]
  if (student === undefined) return ''
  return student.preferredName ?? student.firstName
}

// What a block is called: its subject, its activity, or both, or the words a teacher typed.
//
// Both, joined, because a block that says Math and Speech is the answer to two questions a
// teacher asks of the same box -- which lesson is this, and what is happening to it -- and
// showing one of them would be choosing which of the two they meant. Exported because the
// editor needs the same answer for a draft: two copies of this is two places for a renamed
// subject to stop showing up.
export function titleOf(gb: Gradebook, topic: BlockTopic): string {
  // A typed name wins outright. It is the teacher saying what this block is called, and a
  // name that had to share the box with the subject and the activity it was typed to improve
  // on would be the app arguing with them: "Fall assembly" exists precisely so the block does
  // not read "Reading · Assembly". The two are still on the block and still counted.
  if (topic.label !== undefined && topic.label !== '') return topic.label
  const subject = topic.subjectId === undefined ? undefined : gb.subjects[topic.subjectId]?.name
  const activity = topic.pulloutId === undefined ? undefined : gb.pullouts[topic.pulloutId]?.name
  return [subject, activity].filter((part) => part !== undefined && part !== '').join(' · ')
}

// The block's own color if it has one, otherwise whatever its topic is drawn in.
//
// The subject first where a block names both. A week is read down its subjects -- that is
// what makes one column tell a teacher anything at a glance -- so Math during Speech is
// drawn as Math with the activity said in words on it, rather than recoloured into
// something a teacher has to stop and identify.
// The emoji a block is drawn with, which is its subject's or its activity's.
//
// The subject first, for the reason the color takes it first: Math during Speech is a Math
// block with the activity said in words on it. Nothing of its own on the block -- a teacher
// picking an emoji per block is a decision twenty times a week, and the lists are where
// symbols are chosen once.
function symbolOf(gb: Gradebook, row: TimeBlock): string | undefined {
  const subject =
    row.topic.subjectId === undefined ? undefined : gb.subjects[row.topic.subjectId]?.symbol
  if (subject !== undefined) return subject
  return row.topic.pulloutId === undefined ? undefined : gb.pullouts[row.topic.pulloutId]?.symbol
}

function colorOf(gb: Gradebook, row: TimeBlock): string | undefined {
  if (row.color !== undefined) return row.color
  const subject =
    row.topic.subjectId === undefined ? undefined : gb.subjects[row.topic.subjectId]?.color
  if (subject !== undefined) return subject
  return row.topic.pulloutId === undefined ? undefined : gb.pullouts[row.topic.pulloutId]?.color
}

// ------------------------------------------------------------------- one student

// A resolved day narrowed to one student.
//
// The class's own blocks stay: a week narrowed to a child is still the week they are in,
// and dropping Math from it would leave the pull-out floating against nothing. What goes
// is every some-students block that does not name them, and the all-in track is swept
// again from what is left -- which is the part that cannot be done by filtering two lists
// in a view. Unswept, a child who is never pulled out was shown a day cut into four
// stretches by other children's appointments, which reads as that child leaving the room.
// Narrowed, the track answers the question the narrowing asked: when is this child here.
//
// In the domain rather than in the view because all three views narrow, and because the
// sweep is allInClassFor's and must not be written a second time.
export function forStudent(day: ScheduledDay, studentId: StudentId): ScheduledDay {
  const names = (block: ScheduledBlock) =>
    block.who.kind === 'theseStudents' && block.who.students.includes(studentId)
  const outBlocks = day.outBlocks.filter(names)
  return {
    ...day,
    outBlocks,
    groupBlocks: day.groupBlocks.filter(names),
    // The teacher's own time goes when the week is narrowed to one child, because it is
    // not that child's week: a prep period says nothing about where Maya was. The class's
    // own blocks stay -- narrowing asks what this child's day looked like, and the lessons
    // the class had are part of it.
    ownBlocks: [],
    allInClass: allInClassFor(day.classBlocks, outBlocks),
  }
}

// ------------------------------------------------------------------- all in class

// The stretches when nobody is out of class.
//
// Take the time the whole class is here for, and subtract everything anybody is away for.
// A sweep rather than a grid of minutes, and the two lines that matter are which blocks
// count as a hole: a whole-class block that is away removes itself, and a some-students
// block only counts when it takes somebody away. A group on the rug is deliberately not a
// hole -- everybody is still in the room, which is the entire reason `place` is a field of
// its own rather than something read off the audience.
//
// Where the teacher is does not come into it, and must not. This track is about the class
// being whole: a lesson an aide covered has every child present, and carving a hole in it
// because the teacher was elsewhere would report the class as out of the room on a morning
// they never left it.
export function allInClassFor(
  classBlocks: readonly ScheduledBlock[],
  outBlocks: readonly ScheduledBlock[],
): readonly Interval[] {
  const base = merge(classBlocks.filter((b) => b.place === 'here').map(spanOf))
  const holes = merge([
    ...classBlocks.filter((b) => b.place === 'away').map(spanOf),
    ...outBlocks.map(spanOf),
  ])
  return subtract(base, holes)
}

const spanOf = (b: ScheduledBlock): Interval => ({ from: minutesOf(b.start), to: minutesOf(b.end) })

export function merge(spans: readonly Interval[]): Interval[] {
  const sorted = [...spans].filter((s) => s.to > s.from).sort((a, b) => a.from - b.from)
  const kept: { from: number; to: number }[] = []
  for (const span of sorted) {
    const last = kept[kept.length - 1]
    // Touching counts as joined: a class that goes straight from math to reading is here
    // for one stretch, not two, and a rail drawn in two pieces would say otherwise.
    if (last !== undefined && span.from <= last.to) last.to = Math.max(last.to, span.to)
    else kept.push({ from: span.from, to: span.to })
  }
  return kept
}

export function subtract(base: readonly Interval[], holes: readonly Interval[]): Interval[] {
  let left = [...base]
  for (const hole of holes) {
    const next: Interval[] = []
    for (const span of left) {
      if (hole.to <= span.from || hole.from >= span.to) {
        next.push(span)
        continue
      }
      if (hole.from > span.from) next.push({ from: span.from, to: hole.from })
      if (hole.to < span.to) next.push({ from: hole.to, to: span.to })
    }
    left = next
  }
  return left
}

// How much of two stretches is the same time. Exported for behavior-time.ts, which asks
// the same question of a behavior record and a block.
export function overlap(a: Interval, b: Interval): number {
  return Math.max(0, Math.min(a.to, b.to) - Math.max(a.from, b.from))
}

// --------------------------------------------------------------------------- totals

// Whether a schedule's week is a week at all.
//
// A six-day rotation has none, and a screen that says "per week" over one is wrong by a
// fifth. So the span comes back with the answer and the label follows it.
export type Span = { readonly kind: 'week' } | { readonly kind: 'cycle'; readonly dayCount: number }

// What one combination of subject and activity got. Both absent is the block that named
// neither, which is the same total `other` carries.
export type TopicMinutes = {
  readonly subjectId: SubjectId | undefined
  readonly pulloutId: PulloutId | undefined
  readonly minutes: number
}

export type MinutesByTopic = {
  readonly bySubject: ReadonlyMap<SubjectId, number>
  readonly byPullout: ReadonlyMap<PulloutId, number>
  // The same minutes cut by the pair rather than by each half, so nothing is counted twice.
  //
  // Beside the two maps above and not instead of them, because they answer a different
  // question and both are still asked. How much Math this class gets is the total across
  // every block naming Math, whether or not an activity was happening during it; how the
  // week is divided up is one row per thing that actually happened. A chart drawn from the
  // two maps adds to more than the week holds -- half an hour of Math during Speech is a
  // bar of Math and a bar of Speech, and a teacher reading shares off it is reading shares
  // of a total that never existed.
  readonly byPair: readonly TopicMinutes[]
  readonly other: number
  readonly span: Span
  readonly days: number
}

// What each subject and each pullout gets over a stretch of the calendar.
//
// Over a DateRange rather than "a week", for the reason every other data tab narrows by
// one: with days that differ, a real week is not the usual week, and the honest figure is
// the one the dates actually hold.
export function minutesByTopic(
  gb: Gradebook,
  sectionId: SectionId,
  dates: readonly CalendarDate[],
): MinutesByTopic {
  const bySubject = new Map<SubjectId, number>()
  const byPullout = new Map<PulloutId, number>()
  // Keyed on the two ids together so a block lands in exactly one bucket. The key is an
  // implementation detail and does not leave this function: what comes back is a list
  // carrying the two ids themselves, so nothing downstream has to take a key apart.
  const pairs = new Map<string, TopicMinutes>()
  let other = 0
  let days = 0
  // A rotating class is counted per cycle rather than per week, because a six-day cycle
  // has no week and a figure labeled "a week" over one is wrong by a fifth. Read off the
  // class's rotation once rather than per day.
  const rotation = rotationFor(gb, sectionId)
  const span: Span =
    rotation === undefined ? { kind: 'week' } : { kind: 'cycle', dayCount: rotation.dayCount }

  for (const date of dates) {
    const day = scheduleForDay(gb, sectionId, date)
    if (day.source.kind === 'closed' || day.source.kind === 'nothingSetUp') continue
    days += 1
    for (const block of day.classBlocks) {
      // Where the students are, and deliberately nothing about where the teacher is.
      //
      // An hour of Math taught by an aide while the teacher is at an IEP meeting is still an
      // hour of Math for these children, which is what this figure is asked for. A clause
      // here on the teacher would quietly subtract every covered lesson from the totals a
      // teacher takes to an administrator, and nothing on the screen would say why.
      if (block.place !== 'here') continue
      // Counted under both where a block names both, which is the point of letting it: half
      // an hour of Math during Speech is half an hour of Math and half an hour of Speech, and
      // splitting it between them would be inventing a division the teacher did not make.
      // The two totals are read separately and answer different questions.
      const { subjectId, pulloutId } = block.topic
      if (subjectId !== undefined)
        bySubject.set(subjectId, (bySubject.get(subjectId) ?? 0) + block.minutes)
      if (pulloutId !== undefined)
        byPullout.set(pulloutId, (byPullout.get(pulloutId) ?? 0) + block.minutes)
      if (subjectId === undefined && pulloutId === undefined) other += block.minutes
      const key = `${subjectId ?? ''}|${pulloutId ?? ''}`
      const held = pairs.get(key)
      pairs.set(
        key,
        held === undefined
          ? { subjectId, pulloutId, minutes: block.minutes }
          : { ...held, minutes: held.minutes + block.minutes },
      )
    }
  }
  return { bySubject, byPullout, byPair: [...pairs.values()], other, span, days }
}

// How many minutes of each subject each student misses.
//
// The overlap of every block a student is away for with every subject block the rest of
// the class was here for. This is the number a meeting about a student asks for, and it is
// why `place` is stored rather than worked out from the audience: a therapist who comes
// into the room takes nothing away, and a reading of the audience alone would have this
// backwards for exactly the students it matters most for.
//
// Not `teacher` either, for a plainer reason: who taught the lesson does not change what
// the child who was at speech missed of it.
//
// The Time cards read missedWithClass below, which also counts groups in the room and cuts
// by subject and activity together. This one is read by the minutesMissed dataset.
export function minutesMissed(
  gb: Gradebook,
  sectionId: SectionId,
  dates: readonly CalendarDate[],
): ReadonlyMap<StudentId, ReadonlyMap<SubjectId, number>> {
  const out = new Map<StudentId, Map<SubjectId, number>>()
  for (const date of dates) {
    const day = scheduleForDay(gb, sectionId, date)
    const taught = day.classBlocks.filter(
      (b) => b.place === 'here' && b.topic.subjectId !== undefined,
    )
    for (const away of day.outBlocks) {
      if (away.who.kind !== 'theseStudents') continue
      for (const block of taught) {
        const subjectId = block.topic.subjectId
        if (subjectId === undefined) continue
        const minutes = overlap(spanOf(away), spanOf(block))
        if (minutes === 0) continue
        for (const studentId of away.who.students) {
          const forStudent = out.get(studentId) ?? new Map<SubjectId, number>()
          forStudent.set(subjectId, (forStudent.get(subjectId) ?? 0) + minutes)
          out.set(studentId, forStudent)
        }
      }
    }
  }
  return out
}

// The part of one stretch that falls inside another, or nothing where they do not meet.
export function clip(a: Interval, b: Interval): Interval | undefined {
  const from = Math.max(a.from, b.from)
  const to = Math.min(a.to, b.to)
  return from < to ? { from, to } : undefined
}

// The blocks of a day set for only some students and naming this one, earliest first:
// the ones that take them out of the room and the ones that keep them in it.
export function ownBlocksFor(day: ScheduledDay, studentId: StudentId): readonly ScheduledBlock[] {
  return [...day.outBlocks, ...day.groupBlocks]
    .filter((b) => b.who.kind === 'theseStudents' && b.who.students.includes(studentId))
    .sort((a, b) => minutesOf(a.start) - minutesOf(b.start))
}

// What a block is about, as a key: the same Speech on Monday and on Wednesday is one thing.
// The typed name is part of it, because a block with only a name has nothing else.
export function topicKey(topic: BlockTopic): string {
  return `${topic.subjectId ?? ''}|${topic.pulloutId ?? ''}|${topic.label ?? ''}`
}

// A piece of a class block one student was not with the class for, and the block that had
// them instead.
export type TakenPiece = { readonly span: Interval; readonly by: ScheduledBlock }

// The pieces of one class block that one student was not with the class for.
//
// Every block set for only some students and naming this one: the ones that take them out of
// the room and the ones that keep them in it. minutesMissed above reads the first kind only.
//
// A group in the room naming the same subject as the class block is not a piece. A reading
// group during Reading is that child's Reading. A block that takes the child out of the room
// counts whatever it names.
//
// Each minute once. A child on two blocks at the same time is given to the one that starts
// first, and the second is left what the first did not cover.
export function takenFrom(
  day: ScheduledDay,
  studentId: StudentId,
  block: ScheduledBlock,
): readonly TakenPiece[] {
  const taking = ownBlocksFor(day, studentId)
  const pieces: TakenPiece[] = []
  const covered: Interval[] = []
  for (const by of taking) {
    if (
      by.place === 'here' &&
      by.topic.subjectId !== undefined &&
      by.topic.subjectId === block.topic.subjectId
    )
      continue
    const within = clip(spanOf(by), spanOf(block))
    if (within === undefined) continue
    for (const span of subtract([within], covered)) pieces.push({ span, by })
    covered.push(within)
  }
  return pieces
}

// What had a student while the class did something else, and for how long.
export type MissedCause = {
  // The block's topic, so the same Speech on Monday and on Wednesday is one cause.
  readonly key: string
  // What that block is called on the week.
  readonly title: string
  readonly minutes: number
}

// What one student missed of one combination of subject and activity, and to what. The
// causes add up to the minutes.
export type MissedTopic = TopicMinutes & { readonly causes: readonly MissedCause[] }

// What each student misses of what the class does, by subject and activity together, and
// what had them instead.
//
// The same pair minutesByTopic cuts the class's time by, so a row here can be read against
// the row there: ninety minutes missed of the ten hours the class got. A class block naming
// neither is the same "everything else" total.
export function missedWithClass(
  gb: Gradebook,
  sectionId: SectionId,
  dates: readonly CalendarDate[],
): ReadonlyMap<StudentId, readonly MissedTopic[]> {
  type Row = {
    subjectId: SubjectId | undefined
    pulloutId: PulloutId | undefined
    minutes: number
    causes: Map<string, MissedCause>
  }
  const out = new Map<StudentId, Map<string, Row>>()
  for (const date of dates) {
    const day = scheduleForDay(gb, sectionId, date)
    const students = new Set<StudentId>()
    for (const b of [...day.outBlocks, ...day.groupBlocks])
      if (b.who.kind === 'theseStudents') for (const id of b.who.students) students.add(id)
    for (const block of day.classBlocks) {
      if (block.place !== 'here') continue
      const { subjectId, pulloutId } = block.topic
      const pair = `${subjectId ?? ''}|${pulloutId ?? ''}`
      for (const studentId of students) {
        for (const { span, by } of takenFrom(day, studentId, block)) {
          const minutes = span.to - span.from
          const rows = out.get(studentId) ?? new Map<string, Row>()
          out.set(studentId, rows)
          const row: Row = rows.get(pair) ?? {
            subjectId,
            pulloutId,
            minutes: 0,
            causes: new Map<string, MissedCause>(),
          }
          rows.set(pair, row)
          row.minutes += minutes
          const key = topicKey(by.topic)
          const cause = row.causes.get(key)
          row.causes.set(key, {
            key,
            title: by.title,
            minutes: (cause?.minutes ?? 0) + minutes,
          })
        }
      }
    }
  }
  return new Map(
    [...out].map(([studentId, rows]) => [
      studentId,
      [...rows.values()].map((row) => ({ ...row, causes: [...row.causes.values()] })),
    ]),
  )
}

// How many minutes each student has on each block of their own, by what the block is about.
//
// What a behavior during speech is read against: eight minutes lost of the six hours of
// speech this child had. Keyed by topicKey, the key a behavior row for such a block carries.
export function ownBlockMinutes(
  gb: Gradebook,
  sectionId: SectionId,
  dates: readonly CalendarDate[],
): ReadonlyMap<StudentId, ReadonlyMap<string, number>> {
  const out = new Map<StudentId, Map<string, number>>()
  for (const date of dates) {
    const day = scheduleForDay(gb, sectionId, date)
    for (const block of [...day.outBlocks, ...day.groupBlocks]) {
      if (block.who.kind !== 'theseStudents') continue
      const key = topicKey(block.topic)
      for (const studentId of block.who.students) {
        const forStudent = out.get(studentId) ?? new Map<string, number>()
        out.set(studentId, forStudent)
        forStudent.set(key, (forStudent.get(key) ?? 0) + block.minutes)
      }
    }
  }
  return out
}

// How many minutes of each activity each student is actually scheduled for, against what the
// activity says is required. A shortfall is a thing to show on the screen rather than to
// discover in a meeting.
//
// Every block naming an activity, not only the ones that name children. A whole-class
// assembly of forty minutes is forty minutes of assembly for every child in the room, and
// counting it for nobody left the one number a teacher can use to answer "where does this
// child's time actually go" with a hole in it exactly the size of everything the class does
// together. Reading it off the roster is what makes the answer complete.
//
// The roster rather than the enrollments as they stand now: a child who left in March was in
// the room for the assemblies up to March, and their minutes are theirs. See rosterAt.
export function pulloutMinutes(
  gb: Gradebook,
  sectionId: SectionId,
  dates: readonly CalendarDate[],
): ReadonlyMap<StudentId, ReadonlyMap<PulloutId, number>> {
  const out = new Map<StudentId, Map<PulloutId, number>>()
  const add = (studentId: StudentId, pulloutId: PulloutId, minutes: number) => {
    const forStudent = out.get(studentId) ?? new Map<PulloutId, number>()
    forStudent.set(pulloutId, (forStudent.get(pulloutId) ?? 0) + minutes)
    out.set(studentId, forStudent)
  }
  for (const date of dates) {
    const day = scheduleForDay(gb, sectionId, date)
    for (const block of [...day.classBlocks, ...day.outBlocks, ...day.groupBlocks]) {
      const pulloutId = block.topic.pulloutId
      if (pulloutId === undefined) continue
      if (block.who.kind === 'theseStudents') {
        for (const studentId of block.who.students) add(studentId, pulloutId, block.minutes)
      } else {
        for (const studentId of rosterAt(gb, sectionId, date))
          add(studentId, pulloutId, block.minutes)
      }
    }
  }
  return out
}

// One school week of a range, and what it delivered of one activity to one child.
export type ServiceWeek = {
  readonly monday: CalendarDate
  readonly minutes: number
  // Whether this week may be held against a weekly requirement.
  //
  // Only a week that could have delivered one. A requirement is written per week, so the
  // comparison is per week -- but a week the school was shut for a day, or that the range
  // only covers part of, or that the child was not here for, has no business being called
  // short. `why` says which, so the screen can name it rather than quietly dropping it.
  readonly judged: boolean
  readonly why?: 'partWeek' | 'closed' | 'notEnrolled'
}

// What one child is owed of one service each week, or undefined where nothing says.
//
// The child's own row wins, and the figure on the activity is the fallback. Two children on
// the same service are routinely owed different amounts -- thirty minutes of speech for one
// and ninety for another is ordinary on a caseload -- so the per-child row is the answer
// wherever there is one, and the activity's number goes on serving the classes where every
// child on it is owed the same.
//
// Here rather than in the screen that reads it, because two screens read it: the Trends card
// judges weeks against it and the Setup panel shows what a child will be judged against.
export function requiredMinutes(
  gb: Gradebook,
  pulloutId: PulloutId,
  studentId: StudentId,
): number | undefined {
  return (
    gb.serviceMinutes[serviceMinutesKey(pulloutId, studentId)]?.minutesPerWeek ??
    gb.pullouts[pulloutId]?.minutesPerWeek
  )
}

// What each child actually got of each activity, week by week.
//
// Weeks rather than a total, and this is the whole of why: a requirement of sixty minutes a
// week compared against a term's minutes has to be divided by something, and there is no
// honest divisor. Averaging a term of speech over its school days reported fifty-nine
// minutes a week against a requirement of sixty -- a shortfall invented out of one public
// holiday, on a screen whose entire purpose is to be trusted in a meeting.
//
// So nothing is averaged. Each week is compared on its own, and a week that could not have
// delivered is set aside by name instead of counted short.
//
// Built on pulloutMinutes a week at a time rather than counting blocks again here. Every day
// it reads goes through scheduleForDay, which is memoized per date, so a range costs the same
// as it would in one pass.
export function serviceWeeks(
  gb: Gradebook,
  sectionId: SectionId,
  dates: readonly CalendarDate[],
): ReadonlyMap<StudentId, ReadonlyMap<PulloutId, readonly ServiceWeek[]>> {
  const weeks = new Map<CalendarDate, CalendarDate[]>()
  for (const date of [...dates].sort()) {
    const monday = mondayOf(date)
    const week = weeks.get(monday)
    if (week === undefined) weeks.set(monday, [date])
    else week.push(date)
  }

  // Every pair that appears anywhere in the range, so a week in which a child got nothing
  // still shows as a week in which they got nothing. A sparse read would silently drop the
  // missed sessions, which are the only rows anybody is looking for.
  const pairs = new Map<StudentId, Set<PulloutId>>()

  // Every pair the paperwork names, whether or not the timetable has anything on it.
  //
  // This is what a requirement row buys that a figure on the activity could not. A child
  // owed sixty minutes of speech and never put on a block used to be indistinguishable from
  // a child who was never meant to have it: both had no minutes, so neither had a row, so
  // the screen showed nothing at all. Seeded here, the child appears with zero minutes every
  // week and reads as the whole amount short.
  for (const row of Object.values(gb.serviceMinutes)) {
    if (gb.pullouts[row.pulloutId]?.sectionId !== sectionId) continue
    const mine = pairs.get(row.studentId) ?? new Set<PulloutId>()
    mine.add(row.pulloutId)
    pairs.set(row.studentId, mine)
  }
  const perWeek: {
    monday: CalendarDate
    judged: boolean
    why?: ServiceWeek['why']
    got: ReadonlyMap<StudentId, ReadonlyMap<PulloutId, number>>
    here: ReadonlySet<StudentId>
  }[] = []

  for (const [monday, days] of [...weeks].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const got = pulloutMinutes(gb, sectionId, days)
    for (const [studentId, byActivity] of got) {
      const mine = pairs.get(studentId) ?? new Set<PulloutId>()
      for (const activityId of byActivity.keys()) mine.add(activityId)
      pairs.set(studentId, mine)
    }
    // Here for the whole week, which is what lets a child who joined on the Wednesday be set
    // aside rather than reported as having missed two days of a service.
    const here = days
      .map((date) => new Set(rosterAt(gb, sectionId, date)))
      .reduce<Set<StudentId> | undefined>(
        (all, day) => (all === undefined ? day : new Set([...all].filter((id) => day.has(id)))),
        undefined,
      )
    const partWeek = days.length < 5
    const closed = days.some((date) => schoolWasClosed(gb, sectionId, date))
    perWeek.push({
      monday,
      judged: !partWeek && !closed,
      ...(partWeek ? { why: 'partWeek' as const } : closed ? { why: 'closed' as const } : {}),
      got,
      here: here ?? new Set<StudentId>(),
    })
  }

  const out = new Map<StudentId, Map<PulloutId, ServiceWeek[]>>()
  for (const [studentId, activities] of pairs) {
    const mine = new Map<PulloutId, ServiceWeek[]>()
    for (const activityId of activities) {
      mine.set(
        activityId,
        perWeek.map((week) => {
          const enrolled = week.here.has(studentId)
          return {
            monday: week.monday,
            minutes: week.got.get(studentId)?.get(activityId) ?? 0,
            judged: week.judged && enrolled,
            ...(week.why !== undefined
              ? { why: week.why }
              : enrolled
                ? {}
                : { why: 'notEnrolled' as const }),
          }
        }),
      )
    }
    out.set(studentId, mine)
  }
  return out
}

// Who was in the class on a date, as ids.
//
// Off the enrollments rather than the store's roster selector, because this file is the rules
// and takes no dependency on the store.
//
// The date matters rather than who is on the roster today. A child who left in March was in
// the room for the assemblies up to March and their minutes are theirs, and a child who
// joined in March was not there for the ones before it. A withdrawal and a transfer both
// carry the date they happened; an enrollment with no start date has always been there, which
// is what the field being optional means.
function rosterAt(gb: Gradebook, sectionId: SectionId, date: CalendarDate): readonly StudentId[] {
  return Object.values(gb.enrollments)
    .filter((e) => e.sectionId === sectionId)
    .filter((e) => e.startDate === undefined || e.startDate <= date)
    .filter((e) => e.status.kind === 'active' || e.status.date > date)
    .map((e) => e.studentId)
}

// The activities a class runs, in the order they are set up.
export function pulloutsForSection(gb: Gradebook, sectionId: SectionId): Pullout[] {
  return Object.values(gb.pullouts)
    .filter((p) => p.sectionId === sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder)
}

// The dates a repeating timetable is read over.
//
// Deliberately not rangeBounds, which closes an open range using the dates something was
// recorded on. A block that repeats every Tuesday has no last occurrence, so there is
// nothing to close the range with: asking for "all dates" over a timetable is asking for
// an infinite span. So an open end falls back to the class's own year, and a class with no
// grading periods yet falls back to this week -- five days a teacher can see rather than
// an empty screen.
//
// In the domain because two callers need the same answer: the schedule cards on the Trends
// tab, and the table viewer's timetable datasets. A second copy of this rule would be a
// second answer to "how much time does this class get", and the two would drift.
export function scheduleBounds(
  range: DateRange,
  terms: readonly Term[],
  today: CalendarDate,
): { start: CalendarDate; end: CalendarDate } {
  const monday = mondayOf(today)
  const first = terms[0]
  const last = terms[terms.length - 1]
  return {
    start: range.start ?? first?.startDate ?? monday,
    end: range.end ?? last?.endDate ?? shiftDays(monday, 4),
  }
}

// The next date this block meets after a given one.
//
// Here rather than in the interface because it is a question about recurrence, and
// recurrence is decided in this file and nowhere else. Two screens ask it: a new
// assignment made from a lesson is due at the next meeting, and moving a lesson on moves
// it to the next meeting.
//
// Bounded rather than open, because a block that has stopped -- `until` is in the past, or
// its weekday list is empty -- has no next meeting at all, and a walk with no bound would
// run forever looking for one. Well past the end of any school year the question is asked
// within, so a bound reached is an honest "there is not one" rather than a search given up
// on too early.
const FURTHEST_AHEAD = 400

export function nextMeetingAfter(
  gb: Gradebook,
  sectionId: SectionId,
  blockId: TimeBlockId,
  date: CalendarDate,
): CalendarDate | undefined {
  const block = gb.timeBlocks[blockId]
  if (block === undefined) return undefined
  const rotation = rotationFor(gb, sectionId)
  for (let ahead = 1; ahead <= FURTHEST_AHEAD; ahead += 1) {
    const day = shiftDays(date, ahead)
    // A closed day is not a meeting, which is the rule the resolver keeps everywhere else:
    // the block falls on the date, and then the school being shut takes it off again.
    if (schoolWasClosed(gb, sectionId, day)) continue
    if (fallsOn(gb, sectionId, rotation, block.when, day)) return day
  }
  return undefined
}

// Every date this block meets from one date onward, in order, up to a limit.
//
// What "move this lesson on, and everything planned after it with it" walks. Written here
// beside the question above rather than as a loop in the interface, so that both answers
// come from one reading of the recurrence rules.
export function meetingsFrom(
  gb: Gradebook,
  sectionId: SectionId,
  blockId: TimeBlockId,
  date: CalendarDate,
  atMost: number,
): CalendarDate[] {
  const out: CalendarDate[] = []
  let cursor = date
  for (let found = 0; found < atMost; found += 1) {
    const next = nextMeetingAfter(gb, sectionId, blockId, cursor)
    if (next === undefined) return out
    out.push(next)
    cursor = next
  }
  return out
}
