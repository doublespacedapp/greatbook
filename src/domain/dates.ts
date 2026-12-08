import { z } from 'zod'

// Three kinds of time, kept apart by brands.
// CalendarDate: a day with no time zone, "YYYY-MM-DD". Due dates, term bounds.
// Instant: a moment in time as an ISO datetime string. Timestamps such as updatedAt.
// TimeOfDay: a time on a clock, with no day and no zone, "HH:MM". When a behavior happened.

export const CalendarDate = z.iso.date().brand<'CalendarDate'>()
export type CalendarDate = z.infer<typeof CalendarDate>

export const Instant = z.iso.datetime({ offset: true }).brand<'Instant'>()
export type Instant = z.infer<typeof Instant>

// Deliberately not an Instant. What gets written down is what the classroom clock said,
// and pinning that to a zone would move a 9:15 record to another hour on a machine set
// differently, or to another day on one set far enough away.
export const TimeOfDay = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .brand<'TimeOfDay'>()
export type TimeOfDay = z.infer<typeof TimeOfDay>

export function calendarDate(value: string): CalendarDate {
  return CalendarDate.parse(value)
}

export function instant(value: string): Instant {
  return Instant.parse(value)
}

export function timeOfDay(value: string): TimeOfDay {
  return TimeOfDay.parse(value)
}

export function now(clock: () => Date = () => new Date()): Instant {
  return Instant.parse(clock().toISOString())
}

export function todayLocal(clock: () => Date = () => new Date()): CalendarDate {
  const d = clock()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return CalendarDate.parse(`${y}-${m}-${day}`)
}

export function nowTimeLocal(clock: () => Date = () => new Date()): TimeOfDay {
  const d = clock()
  const h = String(d.getHours()).padStart(2, '0')
  const m = String(d.getMinutes()).padStart(2, '0')
  return TimeOfDay.parse(`${h}:${m}`)
}

// How long from one clock time to another, in minutes.
//
// Plain arithmetic on the two halves, for the reason formatTimeOfDay splits rather than
// parses: a TimeOfDay is what the clock on the wall said, and handing it to a Date would
// need a day and a zone it does not have. Negative when the second is earlier, which the
// callers want -- a block whose end precedes its start is a thing to warn about rather
// than a thing to read as zero.
export function minutesBetween(from: TimeOfDay, to: TimeOfDay): number {
  return minutesOf(to) - minutesOf(from)
}

// Minutes since midnight, which is what sorting and overlapping are done in.
export function minutesOf(time: TimeOfDay): number {
  const [h, m] = time.split(':')
  return Number(h) * 60 + Number(m)
}

// The clock time a number of minutes since midnight names.
//
// Clamped to the day rather than wrapping. Nothing in a school day crosses midnight, and a
// drag that ran off the bottom of the grid should stop at the end of the day rather than
// reappear at the top of it.
export function timeOfDayFromMinutes(minutes: number): TimeOfDay {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)))
  const h = String(Math.floor(clamped / 60)).padStart(2, '0')
  const m = String(clamped % 60).padStart(2, '0')
  return TimeOfDay.parse(`${h}:${m}`)
}

// A clock time moved by some minutes, clamped to the same day.
export function addMinutes(time: TimeOfDay, minutes: number): TimeOfDay {
  return timeOfDayFromMinutes(minutesOf(time) + minutes)
}

// ISO calendar dates sort correctly as strings.
export function compareCalendarDates(a: CalendarDate, b: CalendarDate): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function isWithin(date: CalendarDate, start: CalendarDate, end: CalendarDate): boolean {
  return date >= start && date <= end
}

// Which day of the week a date falls on, 0 for Sunday through 6 for Saturday.
//
// Read in UTC, which is the whole reason this exists rather than a new Date() at each call
// site. "2026-01-05" parses as UTC midnight, so asking a local getDay() what weekday it is
// answers for the day before anywhere west of Greenwich -- which would slide every column
// of a term one place for most of the teachers using this.
export function weekdayOf(date: CalendarDate): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay()
}

// Where Monday-first puts a day. Sunday is seventh rather than nought, which is the reading
// mondayOf already takes of a school week.
//
// Beside weekdayOf rather than inside the one screen that first wanted it, because three
// things now order days and all three mean the school week: the behavior tallies' weekday
// bars, the Data tab's Day of the week column, and the filter that offers Monday to Friday.
// Sunday sorting first is the answer a raw getUTCDay gives and is the wrong one everywhere
// in this app -- a week that starts on Sunday is not a week any of these screens is about.
//
// Monday through Friday keep the numbers they already had, 1 to 5, so a filter written
// against them is unaffected and only Sunday moves.
export function weekdayOrder(weekday: number): number {
  return weekday === 0 ? 7 : weekday
}

export function isWeekend(date: CalendarDate): boolean {
  const day = weekdayOf(date)
  return day === 0 || day === 6
}

// The Monday of the week a date is in. Weeks start on Monday because the school week does,
// and a Saturday belongs to the week that has just finished rather than the one ahead.
//
// Here rather than in the one view that first wanted it: three places now group dates into
// school weeks -- the schedule tab's week stepper, the minutes read against a weekly
// requirement, and the range a totals screen falls back to -- and three copies of a
// weekday-arithmetic four-liner is three chances to get the Sunday wrong.
export function mondayOf(date: CalendarDate): CalendarDate {
  const weekday = weekdayOf(date)
  return shiftDays(date, -(weekday === 0 ? 6 : weekday - 1))
}

// Every Monday-to-Friday date from start to end inclusive, in order.
//
// Weekends are dropped and nothing else is. The app has no school calendar, so a holiday
// is a column like any other; inventing one would be a second feature, and a term with a
// few empty columns in it reads perfectly well.
export function weekdaysBetween(start: CalendarDate, end: CalendarDate): CalendarDate[] {
  const dates: CalendarDate[] = []
  const cursor = new Date(`${start}T00:00:00Z`)
  const last = new Date(`${end}T00:00:00Z`)
  while (cursor.getTime() <= last.getTime()) {
    const day = cursor.getUTCDay()
    if (day !== 0 && day !== 6) {
      dates.push(CalendarDate.parse(cursor.toISOString().slice(0, 10)))
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return dates
}

// What a screen is narrowed to, in time.
//
// Two optional ends and nothing else. This is the one question every data tab asks, and it
// used to be asked only as "which grading period", which is narrower than what a teacher
// wants to know: the last two weeks, the stretch since a parent meeting, or the whole year
// are all ordinary questions that no list of periods can express.
//
// A grading period is not a case here. It is a name for a range the class already agreed
// on, so choosing one fills these two fields in and the filter has nothing more to know.
// That is what collapses this from a union into a record: assignments, behaviors, contacts
// and benchmark sittings are all dated, so one shape and one predicate answer for all of
// them, where a variant per kind of narrowing meant a switch at every call site.
//
// Both ends absent means every date, which is what a teacher who has cleared both boxes is
// asking for.
export type DateRange = { start?: CalendarDate; end?: CalendarDate }

export const everyDate: DateRange = {}

// Whether a dated thing falls inside a range, inclusive at both ends.
export function inRange(range: DateRange, date: CalendarDate): boolean {
  return (
    (range.start === undefined || date >= range.start) &&
    (range.end === undefined || date <= range.end)
  )
}

// The two ends of a range made concrete, for the grids, which need a set of day columns
// rather than a question they can ask of one date.
//
// Whichever side the range leaves open is answered from `dated`: the days the class
// actually has something on. Undefined comes back only when there is nothing at all to
// bound, and a caller shows its empty state rather than inventing a year.
export function rangeBounds(
  range: DateRange,
  dated: readonly CalendarDate[],
): { start: CalendarDate; end: CalendarDate } | undefined {
  const start = range.start ?? minOf(dated)
  const end = range.end ?? maxOf(dated)
  return start === undefined || end === undefined ? undefined : { start, end }
}

function minOf(dates: readonly CalendarDate[]): CalendarDate | undefined {
  return dates.reduce<CalendarDate | undefined>(
    (lo, d) => (lo === undefined || d < lo ? d : lo),
    undefined,
  )
}

function maxOf(dates: readonly CalendarDate[]): CalendarDate | undefined {
  return dates.reduce<CalendarDate | undefined>(
    (hi, d) => (hi === undefined || d > hi ? d : hi),
    undefined,
  )
}

// A date moved by some days, forwards or back.
//
// One copy of three lines that had been written out four times -- in the resolver, in the
// schedule actions, in the schedule view and once more as "the Friday of this week" -- each
// building a UTC date, adding, and slicing the ISO string back out. UTC and not local for
// the reason weekdayOf is: a date in this app is a label on a school day, and asking a local
// clock about it moves the answer by one for half the world.
export function shiftDays(date: CalendarDate, days: number): CalendarDate {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return CalendarDate.parse(d.toISOString().slice(0, 10))
}

// The day after a date.
//
// Exists so that one period can be made to start where the last one left off without the
// two sharing a day. A shared boundary day used to be harmless, because work named the
// period it counted toward; now that the dates are the definition, a day in two periods
// is work in two periods.
export function dayAfter(date: CalendarDate): CalendarDate {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return CalendarDate.parse(d.toISOString().slice(0, 10))
}
