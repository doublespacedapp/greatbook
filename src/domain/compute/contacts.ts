import { CalendarDate, compareCalendarDates, isWithin, weekdayOf } from '../dates'
import { cachedBySection } from '../query'
import type { ContactMethodId, SectionId, StudentId } from '../ids'
import type { ContactMethod, ContactRecord, Gradebook, Term } from '../schema'

// Reading the contact log. As with behaviors.ts, nothing here is called by
// course-grade.ts, standard-rollup.ts, or report-card.ts, and nothing in those calls
// anything here. A contact cannot reach a grade because there is no path from one to the
// other.

// The ways a class reaches families, in the order the teacher put them in.
export function contactMethodsForSection(gb: Gradebook, sectionId: SectionId): ContactMethod[] {
  return Object.values(gb.contactMethods)
    .filter((m) => m.sectionId === sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder)
}

// Every record belonging to a class, found through its method, because a record names no
// class of its own.
//
// Cached against the document, the way query.ts caches the leaves under the grades grid
// and for the reason it gives: one paint of the tab asks this from the grid model and from
// the log, and a gradebook that has not been replaced cannot have changed.
export const contactRecordsForSection = cachedBySection((gb, sectionId): ContactRecord[] =>
  Object.values(gb.contactRecords).filter(
    (r) => gb.contactMethods[r.methodId]?.sectionId === sectionId,
  ),
)

// A day in the order it was written. A contact has no time on it -- unlike a behavior,
// which is often timed to the minute because a duration matters at a meeting -- so the
// order records were entered in is the only order there is.
export function compareContactRecords(a: ContactRecord, b: ContactRecord): number {
  const byDate = compareCalendarDates(a.date, b.date)
  if (byDate !== 0) return byDate
  return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0
}

// One column of the grid. isFirstOfWeek carries the heavier border, worked out once here
// rather than by the grid while it paints.
export type ContactColumn = { date: CalendarDate; isFirstOfWeek: boolean }

export function contactColumns(dates: readonly CalendarDate[]): ContactColumn[] {
  return [...dates]
    .sort(compareCalendarDates)
    .map((date) => ({ date, isFirstOfWeek: weekdayOf(date) === 1 }))
}

export function contactCellKey(studentId: StudentId, date: CalendarDate): string {
  return `${studentId}:${date}`
}

// Every record in a class counted by student and day, in one pass, for the reason
// bucketByStudentDay does it in one: asking each of a thousand cells to filter the log
// would be a thousand scans of it.
//
// A count and nothing else. A behavior cell carries two numbers because a behavior has a
// kind; a contact has none, so a cell is just how many.
export function bucketContactsByStudentDay(
  gb: Gradebook,
  sectionId: SectionId,
  within: (date: CalendarDate) => boolean,
): Map<string, number> {
  const cells = new Map<string, number>()
  for (const record of contactRecordsForSection(gb, sectionId)) {
    if (!within(record.date)) continue
    const key = contactCellKey(record.studentId, record.date)
    cells.set(key, (cells.get(key) ?? 0) + 1)
  }
  return cells
}

// The most recent day each student was contacted, over the whole year rather than the
// grading period the grid is showing.
//
// The whole year on purpose. The question this answers is "who have I not reached yet",
// and a child rung in September has been reached whether or not the grid is showing
// September. Narrowing it to the term would report every family as never contacted on the
// first morning of a new quarter, which is the opposite of the truth.
export function lastContactByStudent(
  gb: Gradebook,
  sectionId: SectionId,
): Map<StudentId, CalendarDate> {
  const last = new Map<StudentId, CalendarDate>()
  for (const record of contactRecordsForSection(gb, sectionId)) {
    const seen = last.get(record.studentId)
    if (seen === undefined || record.date > seen) last.set(record.studentId, record.date)
  }
  return last
}

// One record with its method looked up, because a panel shows names and a record holds
// ids.
export type ContactEntry = { record: ContactRecord; method: ContactMethod }

export function describeContact(gb: Gradebook, record: ContactRecord): ContactEntry | undefined {
  const method = gb.contactMethods[record.methodId]
  if (method === undefined) return undefined
  return { record, method }
}

export function isContactInTerm(term: Term, date: CalendarDate): boolean {
  return isWithin(date, term.startDate, term.endDate)
}

// Everything a row of the contact log says, for the search box, on the same principle as
// behaviorSearchText: all of it, because a teacher is working from a fragment and there is
// no telling which field it landed in. "Called mum about reading" should find the record
// whether those words are the method, the person, or the note.
export function contactSearchText(
  entry: ContactEntry,
  studentName: string | undefined,
): (string | undefined)[] {
  return [
    entry.record.note,
    entry.record.contacted,
    studentName,
    entry.method.name,
    entry.record.date,
  ]
}

// How many records hold a method. What the setup list says instead of offering to delete
// it.
export function contactMethodUseCount(gb: Gradebook, methodId: ContactMethodId): number {
  return Object.values(gb.contactRecords).filter((r) => r.methodId === methodId).length
}
