import { common } from '@/copy'

import {
  CalendarDate,
  type DateRange,
  compareCalendarDates,
  inRange,
  isWithin,
  rangeBounds,
  type TimeOfDay,
  weekdayOf,
  weekdayOrder,
} from '../dates'
import type { AntecedentId, BehaviorId, ConsequenceId, SectionId, StudentId } from '../ids'
import { lastFirst } from '../names'
import { cachedBySection } from '../query'
import type {
  Antecedent,
  Behavior,
  BehaviorKind,
  BehaviorRecord,
  Consequence,
  Gradebook,
  Term,
} from '../schema'

import {
  type BehaviorCounting,
  type BehaviorEpisode,
  episodesOf,
  isolated,
} from './behavior-episodes'
import { compareBehaviorRecords } from './behavior-order'

// Reading the behavior log. Nothing in this file is called by course-grade.ts,
// standard-rollup.ts, or report-card.ts, and nothing in those calls anything here. That is
// the separation, not a filter somebody has to remember to apply: a behavior cannot reach
// a grade because there is no path from one to the other.

// The names a class watches for, in the order the teacher put them in.
export function behaviorsForSection(gb: Gradebook, sectionId: SectionId): Behavior[] {
  return Object.values(gb.behaviors)
    .filter((b) => b.sectionId === sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder)
}

export function antecedentsForSection(gb: Gradebook, sectionId: SectionId): Antecedent[] {
  return Object.values(gb.antecedents)
    .filter((a) => a.sectionId === sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder)
}

export function consequencesForSection(gb: Gradebook, sectionId: SectionId): Consequence[] {
  return Object.values(gb.consequences)
    .filter((c) => c.sectionId === sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder)
}

// Every record belonging to a class, found through its behaviors, because a record names
// no class of its own.
//
// Any of them answers. Every behavior on a record comes from the same class -- the
// integrity check in schema/gradebook.ts refuses a record whose behaviors disagree -- so
// the first one that is still in the book says which class the record is in.
// Cached against the document, the way query.ts caches the leaves under the grades grid.
// One paint of this tab asks it from the grid model, from the log, from the calendar's
// marks and from the trends chart -- four walks of the same map, and a lookup per record
// on each, where one will do.
export const behaviorRecordsForSection = cachedBySection((gb, sectionId): BehaviorRecord[] =>
  Object.values(gb.behaviorRecords).filter((r) => sectionOf(gb, r) === sectionId),
)

function sectionOf(gb: Gradebook, record: BehaviorRecord): SectionId | undefined {
  for (const id of record.behaviorIds) {
    const behavior = gb.behaviors[id]
    if (behavior !== undefined) return behavior.sectionId
  }
  return undefined
}

// Kept in its own file so the episode grouping can order records without importing this one.
export { compareBehaviorRecords } from './behavior-order'

// One column of the grid. isFirstOfWeek carries the heavier border, worked out once here
// rather than by the grid while it paints.
export type BehaviorColumn = { date: CalendarDate; isFirstOfWeek: boolean }

// The columns of a grading period: its weekdays, plus any other day inside it that
// actually has something recorded.
//
// The exception is the point. A note written on a Saturday detention or an in-service day
// would otherwise land in no column at all, which is worse than an odd column: it is
// something the teacher entered and then cannot see.
export function behaviorColumns(dates: readonly CalendarDate[]): BehaviorColumn[] {
  return [...dates]
    .sort(compareCalendarDates)
    .map((date) => ({ date, isFirstOfWeek: weekdayOf(date) === 1 }))
}

// How much one student did on one day. Counts rather than the records themselves: thirty
// students across a term is upwards of a thousand cells, and only the cell a teacher
// clicks needs its records read.
//
// Three numbers rather than two, because a record can name several behaviors and they need
// not be of one kind. records is how many things happened; interfering and desired are how
// many of them involved each kind, and a record naming one of each is counted in both. So
// the two kinds do not add up to records, and neither number is a share of the other: one
// answers "how much happened here", the other two "what color was it".
export type BehaviorCell = { records: number; interfering: number; desired: number }

export function emptyCell(): BehaviorCell {
  return { records: 0, interfering: 0, desired: 0 }
}

export function cellKey(studentId: StudentId, date: CalendarDate): string {
  return `${studentId}:${date}`
}

// Every record in a class bucketed by student and day, in one pass.
//
// One pass is the whole reason this exists. Asking each cell to filter the log would be a
// thousand scans of it, which is the shape the grid cost test exists to catch.
export function bucketByStudentDay(
  gb: Gradebook,
  sectionId: SectionId,
  within: (date: CalendarDate) => boolean,
): Map<string, BehaviorCell> {
  const cells = new Map<string, BehaviorCell>()
  for (const record of behaviorRecordsForSection(gb, sectionId)) {
    if (!within(record.date)) continue
    const kinds = new Set(
      record.behaviorIds.map((id) => gb.behaviors[id]?.kind).filter((k) => k !== undefined),
    )
    if (kinds.size === 0) continue
    const key = cellKey(record.studentId, record.date)
    const cell = cells.get(key) ?? emptyCell()
    cell.records += 1
    // Once per kind, not once per behavior. Two shouts in one record are one interfering
    // thing that happened, and counting them twice would paint the cell as a worse
    // morning than the record describes.
    if (kinds.has('interfering')) cell.interfering += 1
    if (kinds.has('desired')) cell.desired += 1
    cells.set(key, cell)
  }
  return cells
}

// One record with its words already looked up, because a panel shows names and a record
// holds ids.
export type BehaviorDayEntry = {
  record: BehaviorRecord
  // In the order the record holds them, which is the order the teacher tapped them in. A
  // name the class no longer has drops out rather than showing as a blank, so a list of
  // two that lost one reads as a list of one. The same rule for all three lists.
  behaviors: Behavior[]
  antecedents: Antecedent[]
  consequences: Consequence[]
}

export function describeRecord(
  gb: Gradebook,
  record: BehaviorRecord,
): BehaviorDayEntry | undefined {
  const named = record.behaviorIds
    .map((id) => gb.behaviors[id])
    .filter((b): b is Behavior => b !== undefined)
  // A record whose every behavior has gone from the book describes nothing that can be
  // read, so it is left out rather than drawn as a row with no name on it.
  if (named.length === 0) return undefined
  return {
    record,
    behaviors: named,
    antecedents: (record.antecedentIds ?? [])
      .map((id) => gb.antecedents[id])
      .filter((a): a is Antecedent => a !== undefined),
    consequences: (record.consequenceIds ?? [])
      .map((id) => gb.consequences[id])
      .filter((c): c is Consequence => c !== undefined),
  }
}

export function isInTerm(term: Term, date: CalendarDate): boolean {
  return isWithin(date, term.startDate, term.endDate)
}

// One record as the calendar draws it.
//
// The calendar needs less of a record than the log does and needs it in a different shape:
// where it goes on a clock, which way it points, and the two lines of words that fit on a
// block an inch tall. Worked out once for a whole span rather than per cell, because a
// month is thirty-five cells and each of them would otherwise walk every record in the
// book.
//
// The kinds are a set rather than one answer. A record names several behaviors and they
// can disagree -- a child who helped a classmate and then called out did both in the same
// moment, off the same transition, and the teacher wrote it once. Nothing here picks a
// winner, for the reason cellFill does not blend the two colors: a record of opposite
// kinds is two things that happened, and one symbol halfway between them would say
// neither.
export type BehaviorMark = {
  recordId: BehaviorRecord['id']
  studentId: StudentId
  // Looked up here rather than at the block, because a record outlives an enrollment and
  // this is the one place that knows what to call somebody who has left.
  studentName: string
  date: CalendarDate
  // Absent where no time was noted, which is the ordinary case for a record written up
  // after the fact. What each view does with that is the view's own decision: the time
  // grids leave it out, the month keeps it beside the day rather than on it.
  timeOfDay: TimeOfDay | undefined
  minutes: number | undefined
  kinds: readonly BehaviorKind[]
  behaviorNames: readonly string[]
  note: string | undefined
}

// Interfering before desired wherever both are on one record, so two blocks side by side
// carry their symbols in the same order and a row of them can be read across.
const KIND_ORDER: readonly BehaviorKind[] = ['interfering', 'desired']

// Every record a class has on the given dates, in the order they happened.
//
// Narrowed by date here rather than by the caller, because the caller is a view holding a
// week or a month and the set of dates it is drawing is the only filter that matters. One
// student where the calendar's own picker names one, which is what makes the two controls
// compose: a teacher reading one child's week sees that child's records and no others.
export function behaviorMarks(
  gb: Gradebook,
  sectionId: SectionId,
  dates: readonly CalendarDate[],
  studentId?: StudentId,
): BehaviorMark[] {
  const wanted = new Set<string>(dates)
  return behaviorRecordsForSection(gb, sectionId)
    .filter((r) => wanted.has(r.date) && (studentId === undefined || r.studentId === studentId))
    .sort(compareBehaviorRecords)
    .map((record): BehaviorMark | undefined => {
      // describeRecord drops a record whose every behavior has left the book, which is the
      // rule to keep: a mark with no name behind it is a triangle a teacher cannot act on.
      const entry = describeRecord(gb, record)
      if (entry === undefined) return undefined
      // A record whose child has gone from the book is left out for the same reason a
      // record with no names left on it is: the block would carry nobody. Removing a
      // student takes their records with them, so this is the half-broken document rather
      // than anything a teacher can arrive at.
      const student = gb.students[record.studentId]
      if (student === undefined) return undefined
      const kinds = KIND_ORDER.filter((kind) => entry.behaviors.some((b) => b.kind === kind))
      return {
        recordId: record.id,
        studentId: record.studentId,
        studentName: lastFirst(student),
        date: record.date,
        timeOfDay: record.timeOfDay,
        minutes: record.minutes,
        kinds,
        behaviorNames: entry.behaviors.map((b) => b.name),
        note: record.note,
      }
    })
    .filter((m): m is BehaviorMark => m !== undefined)
}

// Everything a row of the log says, for the search box to match against.
//
// Everything, deliberately: the note, the child's name, the behavior, what came before and
// what was done, the time, and the date in both the form it is stored in and the form it is
// shown in. A teacher searching a log is working from a fragment of a memory, and there is
// no telling which field that fragment landed in.
//
// The student's name is passed in rather than looked up, because a record can outlive the
// child's enrollment and only the caller knows what to call somebody who has left.
export function behaviorSearchText(
  entry: BehaviorDayEntry,
  studentName: string | undefined,
): (string | undefined)[] {
  return [
    entry.record.note,
    studentName,
    ...entry.behaviors.map((b) => b.name),
    ...entry.behaviors.map((b) => b.kind),
    ...entry.antecedents.map((a) => a.name),
    ...entry.consequences.map((c) => c.name),
    entry.record.timeOfDay,
    entry.record.date,
  ]
}

// How many records hold a name. What the setup list says instead of offering to delete it.
export function behaviorUseCount(gb: Gradebook, behaviorId: BehaviorId): number {
  return Object.values(gb.behaviorRecords).filter((r) => r.behaviorIds.includes(behaviorId)).length
}

export function antecedentUseCount(gb: Gradebook, antecedentId: AntecedentId): number {
  return Object.values(gb.behaviorRecords).filter((r) => r.antecedentIds?.includes(antecedentId))
    .length
}

export function consequenceUseCount(gb: Gradebook, consequenceId: ConsequenceId): number {
  return Object.values(gb.behaviorRecords).filter((r) => r.consequenceIds?.includes(consequenceId))
    .length
}

// What the trends tab reads. Five questions a teacher actually asks of a behavior log, and
// nothing else: is it getting better, what is it, what sets it off, what was done about it,
// and when.
//
// Counts rather than rates. A rate would need a denominator -- days present, lessons
// taught -- that this app does not have, and inventing one would put a number on screen
// that looks precise and is not.
//
// What is counted is a unit: a record, or an episode of records, as the teacher's counting
// says. See behavior-episodes.ts. Every figure below counts units, so the charts agree with
// each other whichever counting is chosen.
// One date on the chart, with who and what made it up, as a day of the week has.
export type BehaviorDay = Omit<BehaviorWeekday, 'weekday'> & { date: CalendarDate }

export type BehaviorTally = { id: string; name: string; count: number; kind?: BehaviorKind }

// One name's count on each point of an axis: each day of the week, or each hour. counts
// lines up with the trends' weekdays or hours, position for position.
export type BehaviorSeries = BehaviorTally & { counts: readonly number[] }

// The three lists a line chart can draw from, ranked the way the bar cards are.
export type BehaviorLines = {
  antecedents: BehaviorSeries[]
  behaviors: BehaviorSeries[]
  consequences: BehaviorSeries[]
}

// One day of the school week over however long the chart covers. A Monday is every Monday
// in the span added together, which is a different question from the one the grid answers:
// not "how was the 14th" but "is it Mondays".
export type BehaviorWeekday = {
  // 1 for Monday through 6 for Saturday and 0 for Sunday, which is what weekdayOf answers
  // and what the weekday names in copy/dates.ts are indexed by. The number rather than the
  // word, because a word is copy.
  weekday: number
  // How many units fell on it.
  count: number
  // What color they were. A unit naming one behavior of each kind is counted in both, so
  // these two need not add up to count -- the same three numbers, for the same reason, as
  // BehaviorCell.
  interfering: number
  desired: number
  // Who and what made up the day. Both are worked out, because which of the two is worth
  // reading depends on who is being looked at: a class asks which children, and one child
  // asks which behaviors. Ranked, so a hover with room for the first few has the worst few.
  //
  // students counts units, so it adds up to count. behaviors counts behaviors named, so it
  // need not -- the same split as units against behaviorsNamed.
  students: BehaviorTally[]
  behaviors: BehaviorTally[]
}

export type BehaviorHour = { hour: number; count: number; interfering: number; desired: number }

export type BehaviorTrends = {
  days: BehaviorDay[]
  // Monday to Friday always, then a weekend day only when something was recorded on it.
  weekdays: BehaviorWeekday[]
  behaviors: BehaviorTally[]
  antecedents: BehaviorTally[]
  consequences: BehaviorTally[]
  // One bucket per hour that has anything in it, so an empty morning takes no room. A unit
  // is placed at the hour it started.
  hours: BehaviorHour[]
  byWeekday: BehaviorLines
  byHour: BehaviorLines
  // What was counted, in the order it happened: what the table under the charts lists.
  units: BehaviorEpisode[]
  // How many records those units hold between them. The same as units.length when each
  // record is counted on its own.
  total: number
  // How many behaviors the units name between them, which is what the behavior tallies are
  // a share of. Separate from the count of units because one unit can name three behaviors:
  // a teacher asking "how much happened" wants the units, and a teacher asking "what share
  // of it was calling out" wants the behaviors, and dividing one by the other would give
  // percentages that add up past a hundred.
  behaviorsNamed: number
  // Units with no time on them. Said out loud rather than left out of the hours silently,
  // because "when does this happen" answered from half the records is a different answer.
  untimed: number
}

// The Monday on or before a date. Weeks rather than days, because a behavior log is
// spiky: one bad Tuesday is not a trend, and a day-by-day line reads as noise.
export function weekStartOf(date: CalendarDate): CalendarDate {
  const d = new Date(`${date}T00:00:00Z`)
  const day = d.getUTCDay()
  // Sunday counts as the end of the week before it, which is how a school week reads.
  const back = day === 0 ? 6 : day - 1
  d.setUTCDate(d.getUTCDate() - back)
  return CalendarDate.parse(d.toISOString().slice(0, 10))
}

// What the trends are narrowed to. Every field absent or empty means the whole class,
// every behavior, every antecedent: the picture a teacher opens the tab on. A list holds
// the names a record may answer to, any one of them being enough, as the log's own
// filters read.
//
// The same three narrowings the behaviors log offers, plus the kind, so a teacher who
// filtered a list down to what they were looking for finds the same handles on the chart
// of it. Answering "when do the shouting-out records happen" needed both tabs before this.
export type BehaviorTrendsFilter = {
  studentId?: StudentId | undefined
  behaviorIds?: readonly BehaviorId[] | undefined
  antecedentIds?: readonly AntecedentId[] | undefined
  kinds?: readonly BehaviorKind[] | undefined
}

// Whether a record's names answer to a list of them. No list, or an empty one, is no
// narrowing.
export function answersTo<T>(chosen: readonly T[] | undefined, named: readonly T[]): boolean {
  return chosen === undefined || chosen.length === 0 || named.some((id) => chosen.includes(id))
}

// Whether one record answers to the narrowings past the student.
//
// A record matches a kind when any behavior on it is of that kind, so one naming a desired
// behavior and an interfering one answers to both filters. It is on both counts because it
// was both things.
function recordMatches(gb: Gradebook, r: BehaviorRecord, filter: BehaviorTrendsFilter): boolean {
  return (
    answersTo(filter.behaviorIds, r.behaviorIds) &&
    answersTo(filter.antecedentIds, r.antecedentIds ?? []) &&
    answersTo(
      filter.kinds,
      r.behaviorIds.flatMap((id) => {
        const kind = gb.behaviors[id]?.kind
        return kind === undefined ? [] : [kind]
      }),
    )
  )
}

// The units a class's log comes to over a range, as the counting says, narrowed as the
// filter says.
//
// Grouped before the behavior, antecedent and kind narrowings are applied, and an episode
// is kept when any record in it matches. An episode is what happened, so narrowing to
// calling out asks for the episodes calling out was part of, whole, rather than for a
// smaller episode made from only its calling-out records.
export function behaviorUnits(
  gb: Gradebook,
  sectionId: SectionId,
  range: DateRange,
  filter: BehaviorTrendsFilter,
  counting: BehaviorCounting,
): BehaviorEpisode[] {
  const records = behaviorRecordsForSection(gb, sectionId).filter(
    (r) =>
      inRange(range, r.date) &&
      (filter.studentId === undefined || r.studentId === filter.studentId),
  )
  return episodesOf(records, counting).filter((unit) =>
    unit.records.some((r) => recordMatches(gb, r, filter)),
  )
}

// The grading periods the chart covers: one the teacher chose, or all of them. Plural
// rather than optional, because "all grading periods" and "this class has none" are
// different answers and an undefined term could not tell them apart.
export function behaviorTrends(
  gb: Gradebook,
  sectionId: SectionId,
  range: DateRange,
  filter: BehaviorTrendsFilter,
  counting: BehaviorCounting = isolated,
): BehaviorTrends {
  const empty: BehaviorTrends = {
    days: [],
    weekdays: [],
    behaviors: [],
    antecedents: [],
    consequences: [],
    hours: [],
    byWeekday: { antecedents: [], behaviors: [], consequences: [] },
    byHour: { antecedents: [], behaviors: [], consequences: [] },
    units: [],
    total: 0,
    behaviorsNamed: 0,
    untimed: 0,
  }

  const units = behaviorUnits(gb, sectionId, range, filter, counting)

  // Every school day the range covers, including the quiet ones. A chart that skipped them
  // would put a calm fortnight next to a bad day and make the gap look like nothing happened
  // for a day rather than for ten. A weekend day is drawn only when something was recorded
  // on it, the rule the weekday chart below keeps.
  //
  // A range open at either end is closed by the dates the class has records on, which is
  // what rangeBounds does: an axis has to start and end somewhere, and there is nothing
  // before the first record worth drawing.
  const bounds = rangeBounds(
    range,
    units.map((u) => u.date),
  )
  if (bounds === undefined) return empty
  const { start: first, end: last } = bounds

  const dates = new Map<CalendarDate, WeekdayBuild>()
  for (let cursor = first; cursor <= last; cursor = addDay(cursor)) {
    const weekday = weekdayOf(cursor)
    if (weekday !== 0 && weekday !== 6) dates.set(cursor, emptyWeekday(weekday))
  }
  // A weekend day recorded on is on the axis whatever the narrowing, so the days stay put
  // when a teacher narrows to one behavior.
  for (const r of behaviorRecordsForSection(gb, sectionId)) {
    const weekday = weekdayOf(r.date)
    if (
      (weekday === 0 || weekday === 6) &&
      r.date >= first &&
      r.date <= last &&
      (filter.studentId === undefined || r.studentId === filter.studentId)
    )
      dates.set(r.date, emptyWeekday(weekday))
  }

  // The five school days are here before the loop is, so a Friday nothing happened on is
  // drawn as nothing rather than dropping off the chart. That is the opposite rule from the
  // hours below, which keep only the buckets that have something in them, and the reason is
  // that a week has a short list of days and a day has no short list of hours: an hour axis
  // left whole would run midnight to midnight for a school day, and a week left whole is
  // five points. It is the same compromise behaviorColumns keeps, weekend days included
  // only when they were recorded on.
  const weekdays = new Map<number, WeekdayBuild>()
  for (const weekday of [1, 2, 3, 4, 5]) weekdays.set(weekday, emptyWeekday(weekday))

  const behaviors = new Map<string, BehaviorTally>()
  const antecedents = new Map<string, BehaviorTally>()
  const consequences = new Map<string, BehaviorTally>()
  const hours = new Map<number, BehaviorHour>()
  // Each name's count at each weekday and each hour, keyed by the name's id and then the
  // axis point.
  const atWeekday: Lines<number> = emptyLines()
  const atHour: Lines<number> = emptyLines()
  let untimed = 0
  let behaviorsNamed = 0
  let total = 0

  for (const unit of units) {
    const named = unit.behaviorIds
      .map((id) => gb.behaviors[id])
      .filter((b): b is Behavior => b !== undefined)
    if (named.length === 0) continue
    const before = unit.antecedentIds
      .map((id) => gb.antecedents[id])
      .filter((a): a is Antecedent => a !== undefined)
    const after = unit.consequenceIds
      .map((id) => gb.consequences[id])
      .filter((c): c is Consequence => c !== undefined)
    total += unit.records.length
    const interfering = named.some((b) => b.kind === 'interfering')
    const desired = named.some((b) => b.kind === 'desired')

    // One unit is one thing that happened. A unit naming both kinds is on both halves, so
    // the two halves of a day need not add up to the units in it.
    const onDate = dates.get(unit.date) ?? emptyWeekday(weekdayOf(unit.date))
    dates.set(unit.date, onDate)
    onDate.count += 1
    if (interfering) onDate.interfering += 1
    if (desired) onDate.desired += 1
    bump(onDate.students, unit.studentId, studentName(gb, unit.studentId))
    for (const behavior of named) bump(onDate.behaviors, behavior.id, behavior.name, behavior.kind)

    // A weekend day is made on demand, which is what keeps a Saturday detention visible
    // without putting an empty Sunday on every chart.
    const weekday = weekdayOf(unit.date)
    const day = weekdays.get(weekday) ?? emptyWeekday(weekday)
    weekdays.set(weekday, day)
    day.count += 1
    if (interfering) day.interfering += 1
    if (desired) day.desired += 1
    // Once per unit for the child, who is one person on a unit, and once per behavior for
    // the behaviors, which is what makes the two breakdowns add up to different totals.
    bump(day.students, unit.studentId, studentName(gb, unit.studentId))
    for (const behavior of named) bump(day.behaviors, behavior.id, behavior.name, behavior.kind)

    // The tallies count each name once per unit. A unit naming two behaviors is on both
    // tallies, and an episode that came back to calling out three times is on its tally
    // once: these bars answer "what was this around", not "how many were there".
    for (const behavior of named) {
      behaviorsNamed += 1
      bump(behaviors, behavior.id, behavior.name, behavior.kind)
      plot(atWeekday.behaviors, behavior, weekday)
    }
    for (const antecedent of before) {
      bump(antecedents, antecedent.id, antecedent.name)
      plot(atWeekday.antecedents, antecedent, weekday)
    }
    for (const consequence of after) {
      bump(consequences, consequence.id, consequence.name)
      plot(atWeekday.consequences, consequence, weekday)
    }

    if (unit.start === null) untimed += 1
    else {
      const hour = Math.floor(unit.start / 60)
      const bucket = hours.get(hour) ?? { hour, count: 0, interfering: 0, desired: 0 }
      bucket.count += 1
      if (interfering) bucket.interfering += 1
      if (desired) bucket.desired += 1
      hours.set(hour, bucket)
      for (const behavior of named) plot(atHour.behaviors, behavior, hour)
      for (const antecedent of before) plot(atHour.antecedents, antecedent, hour)
      for (const consequence of after) plot(atHour.consequences, consequence, hour)
    }
  }

  const ranked = (m: Map<string, BehaviorTally>) =>
    [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

  // Monday first and Sunday last, which is mondayOf's reading of a school week: a Sunday
  // closes the week that has just finished rather than opening the one ahead.
  const days = [...weekdays.values()].sort(
    (a, b) => weekdayOrder(a.weekday) - weekdayOrder(b.weekday),
  )
  const hourList = [...hours.values()].sort((a, b) => a.hour - b.hour)
  const rankedBehaviors = ranked(behaviors)
  const rankedAntecedents = ranked(antecedents)
  const rankedConsequences = ranked(consequences)
  const lines = (at: Lines<number>, axis: readonly number[]): BehaviorLines => ({
    behaviors: seriesOf(rankedBehaviors, at.behaviors, axis),
    antecedents: seriesOf(rankedAntecedents, at.antecedents, axis),
    consequences: seriesOf(rankedConsequences, at.consequences, axis),
  })

  return {
    days: [...dates]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([date, d]) => ({
        date,
        count: d.count,
        interfering: d.interfering,
        desired: d.desired,
        students: ranked(d.students),
        behaviors: ranked(d.behaviors),
      })),
    weekdays: days.map((d) => ({
      weekday: d.weekday,
      count: d.count,
      interfering: d.interfering,
      desired: d.desired,
      students: ranked(d.students),
      behaviors: ranked(d.behaviors),
    })),
    behaviors: rankedBehaviors,
    antecedents: rankedAntecedents,
    consequences: rankedConsequences,
    hours: hourList,
    byWeekday: lines(
      atWeekday,
      days.map((d) => d.weekday),
    ),
    byHour: lines(
      atHour,
      hourList.map((h) => h.hour),
    ),
    units,
    total,
    behaviorsNamed,
    untimed,
  }
}

// A weekday being built. The same fields the finished day has, with the two breakdowns
// still as maps because they are accumulated by id and read out by rank.
type WeekdayBuild = {
  weekday: number
  count: number
  interfering: number
  desired: number
  students: Map<string, BehaviorTally>
  behaviors: Map<string, BehaviorTally>
}

function emptyWeekday(weekday: number): WeekdayBuild {
  return {
    weekday,
    count: 0,
    interfering: 0,
    desired: 0,
    students: new Map(),
    behaviors: new Map(),
  }
}

// Each list's counts by name id and then by axis point, while they are being added up.
type Lines<K> = {
  antecedents: Map<string, Map<K, number>>
  behaviors: Map<string, Map<K, number>>
  consequences: Map<string, Map<K, number>>
}

function emptyLines<K>(): Lines<K> {
  return { antecedents: new Map(), behaviors: new Map(), consequences: new Map() }
}

function plot<K>(into: Map<string, Map<K, number>>, named: { id: string }, at: K): void {
  const counts = into.get(named.id) ?? new Map<K, number>()
  counts.set(at, (counts.get(at) ?? 0) + 1)
  into.set(named.id, counts)
}

function seriesOf<K>(
  ranked: readonly BehaviorTally[],
  at: Map<string, Map<K, number>>,
  axis: readonly K[],
): BehaviorSeries[] {
  return ranked.map((tally) => ({
    ...tally,
    counts: axis.map((point) => at.get(tally.id)?.get(point) ?? 0),
  }))
}

function bump(
  tallies: Map<string, BehaviorTally>,
  id: string,
  name: string,
  kind?: BehaviorKind,
): void {
  const tally = tallies.get(id) ?? { id, name, count: 0, ...(kind === undefined ? {} : { kind }) }
  tally.count += 1
  tallies.set(id, tally)
}

// A child as every list in the app says them, last name first.
//
// Looked up here rather than taken from the caller, which is the opposite of what
// behaviorSearchText does. behaviorSearchText cannot: a log row may be about somebody who
// has left, and only its caller knows what to call them. This can, because a record's
// student is checked against the book by the integrity pass in schema/gradebook.ts -- it is
// the roster that loses a withdrawn child, and the roster is not what is being read here.
function studentName(gb: Gradebook, studentId: StudentId): string {
  const student = gb.students[studentId]
  // A book damaged past that check still shows a line that agrees with the bar above it,
  // rather than a breakdown that silently adds up to less than the day it describes.
  return student === undefined ? common.student : lastFirst(student)
}

function addDay(date: CalendarDate): CalendarDate {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return CalendarDate.parse(d.toISOString().slice(0, 10))
}
