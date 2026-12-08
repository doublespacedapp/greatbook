import {
  type CalendarDate,
  type DateRange,
  inRange,
  rangeBounds,
  weekdaysBetween,
} from '@/domain/dates'

// The day columns a grid shows, for the date range it is narrowed to.
//
// This was written out twice, once in the behaviors selectors and once in the contacts
// ones, differing only in which list of records it walked. The two had already drifted in
// their comments and were one edit away from drifting in behavior.
//
// Every weekday in the range, plus any other day inside it that something was actually
// recorded on. Without the second half a Saturday detention or a Sunday phone call would
// land in no column at all, which is worse than an odd column: it is something the teacher
// entered and cannot see. Days that would appear twice appear once, which is what the set
// is for.
//
// An empty answer means there is nothing to show: a range with open ends and a class with
// no periods and no records has no days to invent, and the caller shows its empty state.
export function dayColumns(
  range: DateRange,
  // What closes an open end: the class's calendar and everything it has dated. These only
  // say how wide the range is.
  bounding: readonly CalendarDate[],
  // Days something was actually recorded on. These earn a column even when they are not
  // weekdays, which is the exception the whole function exists for.
  recorded: readonly CalendarDate[],
): CalendarDate[] {
  const bounds = rangeBounds(range, bounding)
  if (bounds === undefined) return []
  const start = clampStart(bounds.start, bounds.end)
  const days = new Set<string>(weekdaysBetween(start, bounds.end))
  for (const date of recorded) if (inRange(range, date) && date >= start) days.add(date)
  return [...days].sort() as CalendarDate[]
}

// The most columns a grid will build, whatever it is asked for.
//
// Two school years, which is already far past what anyone reads across: a single year is
// around two hundred columns. The cap exists because weekdaysBetween walks a day at a
// time, so an absurd span is not a slow render but a frozen tab -- and a range wide enough
// to do that can arrive from a date input, which reports a complete value on every
// keystroke and so passes through the year 0002 on the way to 2026.
//
// The date filter refuses those years before they reach here. This is the second line: it
// keeps the guarantee at the place that would actually hang, so no later caller has to
// remember it.
const MAX_COLUMNS_DAYS = 366 * 2

// The later of the range's start and the cap, so the columns shown are the ones nearest
// the end of the range. A teacher looking at an over-wide span is looking at recent work.
function clampStart(start: CalendarDate, end: CalendarDate): CalendarDate {
  const span = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)
  const maxSpan = MAX_COLUMNS_DAYS * 24 * 60 * 60 * 1000
  if (!Number.isFinite(span) || span <= maxSpan) return start
  const from = new Date(Date.parse(`${end}T00:00:00Z`) - maxSpan)
  return from.toISOString().slice(0, 10) as CalendarDate
}
