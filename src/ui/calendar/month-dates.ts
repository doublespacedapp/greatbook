import { type CalendarDate, calendarDate, isWeekend, weekdaysBetween } from '@/domain/dates'

// Which dates a month is drawn over, and which of them a drag picked up.
//
// Its own module rather than the month grid's, because the toolbar needs the second of these
// too: the button that marks a run of dates is up there, and a component file that also
// exports a plain function is a component file the dev server cannot hot-reload.

// The school weeks a month is drawn over: Monday to Friday, including the weekdays either
// side of the month that fill out the first and last rows.
//
// A month that begins on a Saturday or a Sunday begins, here, on the Monday after: those two
// dates are weekend days of the month itself, and a row drawn to hold them would be a row of
// five cells with two days in it that a class can never meet on.
export function weeksOf(date: CalendarDate): CalendarDate[][] {
  const first = new Date(`${date.slice(0, 7)}-01T00:00:00Z`)
  const weekday = first.getUTCDay()
  const start = new Date(first)
  if (weekday === 0) start.setUTCDate(2)
  else if (weekday === 6) start.setUTCDate(3)
  else start.setUTCDate(1 - (weekday - 1))

  const weeks: CalendarDate[][] = []
  const cursor = new Date(start)
  const month = date.slice(0, 7)
  for (let w = 0; w < 6; w += 1) {
    const week: CalendarDate[] = []
    for (let d = 0; d < 5; d += 1) {
      week.push(calendarDate(cursor.toISOString().slice(0, 10)))
      cursor.setUTCDate(cursor.getUTCDate() + 1)
    }
    // Over the weekend to the next Monday, which is both the next row's first cell and the
    // test for whether there is a next row: once it has left the month, every weekday of the
    // month has been drawn.
    cursor.setUTCDate(cursor.getUTCDate() + 2)
    weeks.push(week)
    if (cursor.toISOString().slice(0, 7) !== month) break
  }
  return weeks
}

// Which dates a span actually draws.
//
// The day draws one, the week its Monday-to-Friday five, the month every school day it holds.
// Asked here rather than assumed, because the tab holds the week's five days whatever the
// span is -- so anything that reasons about "the dates on show" and reaches for those was
// right in one span out of three. The hidden-block count did exactly that: in the month it
// read 0 while a block on another week sat outside the chosen hours, undrawn and unreachable,
// and in the day it counted blocks that day did not have.
export function datesOnShow(
  span: 'day' | 'week' | 'month',
  on: CalendarDate,
  weekDates: readonly CalendarDate[],
): readonly CalendarDate[] {
  if (span === 'day') return [on]
  if (span === 'month')
    return weeksOf(on)
      .flat()
      .filter((date) => !isWeekend(date))
  return weekDates
}

// A run of dates a drag picked up, by its two ends.
export type Run = { from: CalendarDate; to: CalendarDate }

// Every school day in a run, which is the figure the marks act on: a drag from a Friday to a
// Monday is two days off, not four.
//
// weekdaysBetween rather than a filter over the month's own grid: a run's ends are always
// real dates, so the two give the same answer, and building thirty dates to keep five of them
// was work and a second place for "which days count" to be decided.
export function schoolDaysIn(run: Run | undefined): CalendarDate[] {
  if (run === undefined) return []
  return weekdaysBetween(run.from, run.to)
}
