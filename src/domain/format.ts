import { dates } from '@/copy'

import { CalendarDate, type TimeOfDay, weekdayOf } from './dates'

// How a date and a clock time are said.
//
// In the domain rather than beside the interface, which is where these lived, because
// nothing in them is about a screen: they read a plain string, ask copy for the month
// names and the order to say them in, and hand back another string. The interface was
// simply the only caller until the table viewer needed a date cell to carry its own
// display text, and a dataset is built in the domain.
//
// src/ui/lib/format.ts re-exports every one of these, so a component still imports them
// from where it always did.

// "Oct 16" or "Oct 16, 2026". Calendar dates are plain strings, so no time zone
// shifts the day. The month names and the order they are said in are copy, in
// src/copy/dates.ts; what is left here is the parsing.
export function formatDate(date: CalendarDate | string, withYear = false): string {
  const [y, m, d] = date.split('-')
  const month = dates.monthShort(Number(m) - 1, m ?? '')
  const day = String(Number(d))
  return withYear ? dates.withYear(month, day, y ?? '') : dates.short(month, day)
}

export function formatDateRange(start: string, end: string): string {
  return dates.range(formatDate(start), formatDate(end, true))
}

// "September 2026", for a heading over a month of the calendar.
//
// The long month name rather than the short one the day formats use: this is a title and
// has the room, where "Oct 16" is a figure in a row.
export function formatMonth(date: CalendarDate | string): string {
  const [y, m] = date.split('-')
  return dates.monthAndYear(dates.monthLong(Number(m) - 1, m ?? ''), y ?? '')
}

// A whole date, the way a heading says it: "Monday 14 September".
//
// The weekday comes from weekdayOf, which reads the date in UTC. A CalendarDate is a day
// rather than a moment, and letting a zone shift it would name the wrong day west of
// Greenwich.
export function formatFullDate(date: CalendarDate | string): string {
  const [, m, d] = date.split('-')
  const weekday = dates.weekday(weekdayOf(CalendarDate.parse(date)))
  const month = dates.monthLong(Number(m) - 1, m ?? '')
  return dates.full(weekday, String(Number(d)), month)
}

// "1:30 PM" from the stored "13:30". Split rather than parsed, like the dates above: a
// TimeOfDay is what the clock on the wall said, and handing it to a Date would need a day
// and a zone it does not have.
//
// Midnight and noon are the two the arithmetic gets wrong. Hour 0 is 12 AM and hour 12 is
// 12 PM, so the hour shown is the remainder against 12 with 0 read as 12.
// The same time without the AM or PM, for a box too narrow to hold it.
//
// A block in the week prints "10:20 AM-11:25 AM" under its name, which is seventeen
// characters in a column that can be a hundred and forty pixels wide and half that again
// when two blocks share a minute -- so the line that says when the block is was the one
// thing on the week that was always cut off. The morning or the afternoon is not lost with
// it: the hours are printed down both edges of the week with their AM and PM on, and the
// block is drawn against them.
export function formatTimeShort(time: TimeOfDay | string): string {
  const [h, m] = time.split(':')
  const hour24 = Number(h)
  if (!Number.isFinite(hour24) || m === undefined) return time
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12
  return dates.shortClock(String(hour12), m)
}

// "45m", "1h", "1h 20m": how long something lasted, from a count of minutes.
//
// Beside the clock formats and not among them, because it says a different kind of thing.
// A TimeOfDay is a point -- what the clock on the wall read -- and this is a length, which
// is why it is not rendered as "1:20": a duration written like a clock time reads as one,
// and the two sit in the same tables.
//
// Negative is not a case. Every caller counts minutes that happened, and a shortfall is
// said by the words around the figure rather than by a sign on it, so a negative here
// would be a fault upstream rather than something to render.
export function formatDuration(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes))
  return dates.duration(Math.floor(whole / 60), whole % 60)
}

export function formatTimeOfDay(time: TimeOfDay | string): string {
  const [h, m] = time.split(':')
  const hour24 = Number(h)
  if (!Number.isFinite(hour24) || m === undefined) return time
  const meridiem = hour24 < 12 ? dates.am : dates.pm
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12
  return dates.clock(String(hour12), m, meridiem)
}
