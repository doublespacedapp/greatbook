import {
  type BehaviorCell,
  type BehaviorCounting,
  type BehaviorColumn,
  type BehaviorDayEntry,
  type BehaviorMark,
  type BehaviorTrends,
  type BehaviorTrendsFilter,
  type TeachingMissed,
  type TeachingMissedFilter,
  antecedentUseCount,
  antecedentsForSection,
  behaviorColumns,
  behaviorMarks,
  consequenceUseCount,
  consequencesForSection,
  behaviorTrends,
  behaviorRecordsForSection,
  behaviorUseCount,
  behaviorsForSection,
  bucketByStudentDay,
  cellKey,
  behaviorSearchText,
  compareBehaviorRecords,
  describeRecord,
  emptyCell,
  isolated,
  teachingMissedToBehaviors,
} from '@/domain/compute'
import { type CalendarDate, type DateRange, inRange } from '@/domain/dates'
import { lastFirst } from '@/domain/names'
import { matchesText } from '@/domain/search'
import type { LogSort } from '../ui-prefs-store'
import { dayColumns } from './day-columns'
import type { AntecedentId, BehaviorId, ConsequenceId, SectionId, StudentId } from '@/domain/ids'
import type { Antecedent, Behavior, BehaviorKind, Consequence, Gradebook } from '@/domain/schema'

import { narrowedTo, narrowedToAny, type RosterRow, selectRoster, selectTerms } from './index'
import { memoizeByGradebook } from './memo'

// The names a class watches for, each with how many records hold it. The count is what the
// setup list shows in place of a delete control, so it comes back with the name rather
// than being asked for separately per row.
export const selectBehaviors = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId): { behavior: Behavior; used: number }[] =>
    behaviorsForSection(gb, sectionId).map((behavior) => ({
      behavior,
      used: behaviorUseCount(gb, behavior.id),
    })),
)

export const selectAntecedents = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId): { antecedent: Antecedent; used: number }[] =>
    antecedentsForSection(gb, sectionId).map((antecedent) => ({
      antecedent,
      used: antecedentUseCount(gb, antecedent.id),
    })),
)

export const selectConsequences = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId): { consequence: Consequence; used: number }[] =>
    consequencesForSection(gb, sectionId).map((consequence) => ({
      consequence,
      used: consequenceUseCount(gb, consequence.id),
    })),
)

// cells is positional: cells[i] belongs to columns[i]. A map keyed by date would be the
// obvious shape and the wrong one, since every row would then carry forty-five keys the
// grid already knows.
export type BehaviorGridRow = RosterRow & {
  cells: BehaviorCell[]
  interfering: number
  desired: number
}

export type BehaviorGridModel = { columns: BehaviorColumn[]; rows: BehaviorGridRow[] }

// The behaviors grid: the active roster down the side, the days of the chosen grading
// period across the top, or of every period when none is chosen.
//
// One period is the useful default and stays the default, because what a teacher usually
// asks of this grid is how the term has gone: a quarter is around forty-five columns, and
// a year is closer to two hundred. All of them is offered anyway, for the same reason the
// trends chart offers it -- a teacher looking back over a child's year should not have to
// read it a quarter at a time and hold the rest in their head -- and because `filters` is
// one object shared with the grades grid and the trends chart, so a period chosen there
// and silently overridden here was the filter appearing not to work.
//
// Active students only, matching the other two grids. A withdrawn student's records are
// kept and the list layout still shows them, which is where anyone looking back at a child
// who has left will find them.
export const selectBehaviorGridModel = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId, range: DateRange): BehaviorGridModel => {
    const within = (date: CalendarDate) => inRange(range, date)
    const cells = bucketByStudentDay(gb, sectionId, within)

    // Two different lists, and the difference matters. The class's calendar and its
    // records together say how wide an open-ended range is, so All dates covers the whole
    // year the class keeps rather than only the days it happened to record on. Only the
    // records earn a column of their own: a period that ends on a Saturday would otherwise
    // put a weekend column on the end of the term.
    const recorded = behaviorRecordsForSection(gb, sectionId).map((r) => r.date)
    const bounding = [
      ...selectTerms(gb, sectionId).flatMap((t) => [t.startDate, t.endDate]),
      ...recorded,
    ]
    const columns = behaviorColumns(dayColumns(range, bounding, recorded))
    if (columns.length === 0) return { columns: [], rows: [] }

    const rows = selectRoster(gb, sectionId)
      .filter((r) => r.enrollment.status.kind === 'active')
      .map((r) => {
        const own = columns.map((c) => cells.get(cellKey(r.student.id, c.date)) ?? emptyCell())
        return {
          ...r,
          cells: own,
          interfering: own.reduce((n, c) => n + c.interfering, 0),
          desired: own.reduce((n, c) => n + c.desired, 0),
        }
      })

    return { columns, rows }
  },
)

// Every record the calendar draws over a span, ready to place on a clock.
//
// Keyed by the whole span rather than by the day, unlike selectBehaviorDay below. A week
// asks once for five dates and a month once for thirty-five, which is one entry each
// through the cache; asking per cell would be thirty-five entries recomputed on every
// paint, which is the shape that comment warns about.
//
// The student is part of the key because the calendar's own picker narrows by one, and a
// teacher moving between "everyone" and one child should get two cached answers rather
// than one that keeps being thrown away.
export const selectBehaviorMarks = memoizeByGradebook(
  (
    gb: Gradebook,
    sectionId: SectionId,
    dates: readonly CalendarDate[],
    studentId: StudentId | null,
  ): BehaviorMark[] => behaviorMarks(gb, sectionId, dates, studentId ?? undefined),
)

// One student's day, with every record's words looked up.
//
// Keyed per student and date, which makes it right for the panel a teacher opened and
// emphatically wrong for building the grid: a thousand entries through memoizeByGradebook's
// ceiling would evict on every paint. The grid is built from one pass instead.
export const selectBehaviorDay = memoizeByGradebook(
  (gb: Gradebook, studentId: StudentId, date: CalendarDate): BehaviorDayEntry[] =>
    Object.values(gb.behaviorRecords)
      .filter((r) => r.studentId === studentId && r.date === date)
      .sort(compareBehaviorRecords)
      .map((r) => describeRecord(gb, r))
      .filter((e): e is BehaviorDayEntry => e !== undefined),
)

export type BehaviorLogFilters = {
  studentIds: readonly StudentId[]
  behaviorIds: readonly BehaviorId[]
  antecedentIds: readonly AntecedentId[]
  consequenceIds: readonly ConsequenceId[]
  // Interfering, desired, or both. Empty is every record, as every list here is.
  kinds: readonly BehaviorKind[]
  range: DateRange
  search: string
  sort: LogSort
}

// The log, as a flat list in the order asked for.
//
// It used to come back grouped by day, which forced newest-day-first: the grouping was the
// ordering. Sorting by student had no way to exist. The list groups by day itself now, and
// only when the sort is a date sort, so ordering and grouping are separate questions.
export const selectBehaviorLog = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId, filters: BehaviorLogFilters): BehaviorDayEntry[] => {
    const nameOf = (id: StudentId) => {
      const student = gb.students[id]
      return student === undefined ? undefined : lastFirst(student)
    }
    return (
      behaviorRecordsForSection(gb, sectionId)
        .filter(
          (r) =>
            inRange(filters.range, r.date) &&
            narrowedTo(filters.studentIds, r.studentId) &&
            // A record matches on holding the name anywhere in its list, so narrowing to
            // "after a transition" keeps the shout that followed a transition and a
            // reminder both. True of the chosen side too, now that it is a list: two
            // antecedents chosen keep a record naming either.
            narrowedToAny(filters.behaviorIds, r.behaviorIds) &&
            narrowedToAny(filters.antecedentIds, r.antecedentIds ?? []) &&
            narrowedToAny(filters.consequenceIds, r.consequenceIds ?? []) &&
            // A record names behaviors rather than a kind, so it is kept when any of the
            // names it holds is of any kind asked for. The same rule the name filters
            // follow, read through what each name is.
            narrowedToAny(
              filters.kinds,
              r.behaviorIds.map((id) => gb.behaviors[id]?.kind).filter((k) => k !== undefined),
            ),
        )
        .map((r) => describeRecord(gb, r))
        .filter((e): e is BehaviorDayEntry => e !== undefined)
        // Everything on the row, so a teacher who remembers a word of the note or the
        // child's name finds the record either way. See behaviorSearchText.
        .filter((e) =>
          matchesText(filters.search, behaviorSearchText(e, nameOf(e.record.studentId))),
        )
        .sort((a, b) => compareLog(a.record, b.record, filters.sort, nameOf))
    )
  },
)

// Newest first, oldest first, or by child. Shared with the contact log, which sorts the
// same three ways: both are logs of dated records against a roster.
//
// Within one day the records keep the order they were written in, which compareRecords
// gives, because that is the only honest order for two things with no time between them.
export type LogRecord = { date: CalendarDate; studentId: StudentId; createdAt: string }

export function compareLog<T extends LogRecord>(
  a: T,
  b: T,
  sort: LogSort,
  nameOf: (id: StudentId) => string | undefined,
): number {
  // Written-in order, which is what two records on one day with no time between them have.
  const written = a.createdAt.localeCompare(b.createdAt)
  switch (sort) {
    case 'newest':
      return b.date.localeCompare(a.date) || written
    case 'oldest':
      return a.date.localeCompare(b.date) || written
    case 'student':
      // A child who has left the class has no name to sort by, and goes last rather than
      // first, which an empty string would have done.
      return (
        (nameOf(a.studentId) ?? '￿').localeCompare(nameOf(b.studentId) ?? '￿') ||
        b.date.localeCompare(a.date) ||
        written
      )
    default: {
      const never: never = sort
      throw new Error(`Unhandled sort ${String(never)}`)
    }
  }
}

// One class's behavior over a span of dates, for the trends tab.
//
// Keyed on the whole filter, so the class picture and one child's are separate answers
// rather than one recomputed as the teacher switches between them.
export const selectBehaviorTrends = memoizeByGradebook(
  (
    gb: Gradebook,
    sectionId: SectionId,
    range: DateRange,
    filter: BehaviorTrendsFilter,
    counting: BehaviorCounting = isolated,
  ): BehaviorTrends => behaviorTrends(gb, sectionId, range, filter, counting),
)

// What interfering behavior cost in teaching, for the same tab. Keyed on the whole
// narrowing for the reason selectBehaviorTrends is, and apart from it because the kind is
// not a question this figure takes: it is interfering by definition.
export const selectTeachingMissedToBehaviors = memoizeByGradebook(
  (
    gb: Gradebook,
    sectionId: SectionId,
    range: DateRange,
    filter: TeachingMissedFilter,
  ): TeachingMissed => teachingMissedToBehaviors(gb, sectionId, range, filter),
)
