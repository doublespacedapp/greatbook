import { common } from '@/copy'
import { type DateRange, everyDate, todayLocal } from '@/domain/dates'
import type { Term } from '@/domain/schema'
import type { GradeFilters } from '@/store'

import { formatDate, formatDateRange } from './format'

// What a stored date filter means, in one place, for every tab that has one.
//
// This replaced a three-state grading-period choice: one period, all of them, or nothing
// chosen yet. Two of those three were only different because a period is a name rather
// than a range -- "all of them" had to be its own value because there was no range that
// meant every date, and a chosen period had to be an id because a period was what an
// assignment named. Neither is true now: every date is a range with both ends open, and a
// period is a range with both ends set.
//
// What survives from the old version is the one distinction that was actually about the
// teacher: nothing chosen yet is not the same as all dates. A tab opens on the period
// today falls in, because a teacher opening a tab is nearly always asking about this week.

// null means the teacher has not chosen, and the tab uses its own default. Not the same as
// everyDate, which is a teacher asking for the whole year.
export type RangeChoice = DateRange | null

// The period today falls in, as a range. Undefined in the summer, when today falls in no
// period at all, and for a class with none set up.
export function currentTermRange(terms: readonly Term[]): DateRange | undefined {
  const today = todayLocal()
  const term = terms.find((t) => today >= t.startDate && today <= t.endDate)
  return term === undefined ? undefined : { start: term.startDate, end: term.endDate }
}

// What a stored choice comes to, given what the class's calendar looks like.
//
// A tab passes its own fallback, because tabs genuinely want different things when nothing
// has been chosen: the grids want one period, since a year is a couple of hundred day
// columns, and the benchmarks tab wants every date, since a screener is three sittings
// across a year and one period would show a single column.
//
// There is no longer a "this class has no grading periods" case. That state existed
// because a grading-period filter is meaningless without grading periods; a date filter is
// not, so a class with none falls back to every date and the tab works.
export function resolveRange(
  choice: RangeChoice,
  terms: readonly Term[],
  fallback: 'currentTerm' | 'everyDate' = 'currentTerm',
): DateRange {
  if (choice !== null) return choice
  if (fallback === 'everyDate') return everyDate
  return currentTermRange(terms) ?? firstTermRange(terms) ?? everyDate
}

function firstTermRange(terms: readonly Term[]): DateRange | undefined {
  const first = terms[0]
  return first === undefined ? undefined : { start: first.startDate, end: first.endDate }
}

// What to call a range on screen.
//
// A range that is exactly one of the class's grading periods is called by its name, which
// is how choosing "Quarter 2" goes on reading as Quarter 2 rather than as the dates behind
// it. Nothing is stored to make that work -- the dates are matched against the periods
// each time -- which is why re-dating a period leaves a filter set to the old dates
// showing as a custom range. That is honest: it is the old dates.
export function rangeLabel(range: DateRange, terms: readonly Term[]): string {
  const term = termMatching(range, terms)
  if (term !== undefined) return term.name
  // Tested for what is present rather than for what is missing, so each branch narrows on
  // its own and neither end needs an assertion to be read.
  const { start, end } = range
  if (start !== undefined && end !== undefined) return formatDateRange(start, end)
  if (start !== undefined) return common.since(formatDate(start, true))
  if (end !== undefined) return common.upTo(formatDate(end, true))
  return common.allDates
}

// The class's grading period whose dates are exactly this range, if any.
export function termMatching(range: DateRange, terms: readonly Term[]): Term | undefined {
  if (range.start === undefined || range.end === undefined) return undefined
  return terms.find((t) => t.startDate === range.start && t.endDate === range.end)
}

// The grades tab's filters with the date range already resolved.
//
// A view turns the stored choice into a range once and hands one of these down, so nothing
// below a view has to know that "not chosen" is a state the stored value can hold.
export type ResolvedGradeFilters = GradeFilters & { range: DateRange }
