import { type CalendarDate, type DateRange, inRange, isWithin } from './dates'
import type { AssignmentId, SectionId, StudentId } from './ids'
import { scoreKey } from './ids'
import type { Assignment, Enrollment, Gradebook, Score, Section, Term } from './schema'

// Read-only lookups over a gradebook document, all pure: the same document always
// gives the same answer.
//
// Three of them are cached against the document they were asked about. A gradebook is
// immutable, so a document that has not been replaced cannot have changed, which makes
// its identity a safe cache key and a WeakMap the right place to keep the answer.
// These three are the leaves every computation ends at, and they are asked the same
// question once per row and once per column of a grid; without this, one paint walks
// every assignment in the gradebook a few hundred times.

// Exported for the two leaves that live in compute/ rather than here: the behavior log's
// and the contact log's records, which are asked the same question four times over in one
// paint of their tab.
export function cachedBySection<T>(
  compute: (gb: Gradebook, sectionId: SectionId) => T,
): (gb: Gradebook, sectionId: SectionId) => T {
  const cache = new WeakMap<Gradebook, Map<SectionId, T>>()
  return (gb, sectionId) => {
    let bySection = cache.get(gb)
    if (bySection === undefined) {
      bySection = new Map()
      cache.set(gb, bySection)
    }
    const hit = bySection.get(sectionId)
    if (hit !== undefined) return hit
    const value = compute(gb, sectionId)
    bySection.set(sectionId, value)
    return value
  }
}

export function enrollmentsForStudent(gb: Gradebook, studentId: StudentId): Enrollment[] {
  return Object.values(gb.enrollments).filter((e) => e.studentId === studentId)
}

export const enrollmentsForSection = cachedBySection((gb, sectionId): Enrollment[] =>
  Object.values(gb.enrollments)
    .filter((e) => e.sectionId === sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder),
)

// One student in one class, found through the same cached list.
const enrollmentIndex = cachedBySection((gb, sectionId) => {
  const byStudent = new Map<StudentId, Enrollment>()
  for (const e of enrollmentsForSection(gb, sectionId)) byStudent.set(e.studentId, e)
  return byStudent
})

export function enrollmentFor(
  gb: Gradebook,
  studentId: StudentId,
  sectionId: SectionId,
): Enrollment | undefined {
  return enrollmentIndex(gb, sectionId).get(studentId)
}

export function sectionsForStudent(gb: Gradebook, studentId: StudentId): Section[] {
  return enrollmentsForStudent(gb, studentId)
    .map((e) => gb.sections[e.sectionId])
    .filter((s): s is Section => s !== undefined)
}

export const assignmentsForSection = cachedBySection((gb, sectionId): Assignment[] =>
  Object.values(gb.assignments)
    .filter((a) => a.sectionId === sectionId)
    .sort(byAssignmentOrder),
)

// Due date, then assigned date, then creation time. The order used for "most recent".
export function byAssignmentOrder(a: Assignment, b: Assignment): number {
  if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1
  const aa = a.assignedDate ?? ''
  const ba = b.assignedDate ?? ''
  if (aa !== ba) return aa < ba ? -1 : 1
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1
  return a.sortOrder - b.sortOrder
}

export function scoreFor(
  gb: Gradebook,
  studentId: StudentId,
  assignmentId: AssignmentId,
): Score | undefined {
  return gb.scores[scoreKey(studentId, assignmentId)]
}

// Whether an assignment falls in what a screen is narrowed to.
//
// This is inRange over the due date and nothing more, which is the point of it having a
// name at all: an assignment used to carry the grading period it counted toward as a
// field of its own, so asking this took a different form from asking it of a behavior or a
// contact. Now that the period is read from the date, every dated thing in the gradebook
// answers the same question the same way, and a grading period is one range among others.
export function assignmentInRange(assignment: Assignment, range: DateRange): boolean {
  return inRange(range, assignment.dueDate)
}

// Which of a class's grading periods a date falls in, if any.
//
// Undefined for a date no period covers -- a summer assignment, or one due in a break --
// which the callers show as a blank rather than guessing at the nearest period.
//
// The first match wins. Periods are not supposed to overlap, and Setup refuses to save
// one that does, so there is only ever one match to find in a class set up through the app.
export function termOn(terms: readonly Term[], date: CalendarDate): Term | undefined {
  return terms.find((t) => isWithin(date, t.startDate, t.endDate))
}

// Every mark recorded against one class: scores on its assignments, and results in its
// benchmark sessions. Asked when a teacher is about to delete a class, so the warning can
// say what goes with it.
export function countScoresInSection(gb: Gradebook, sectionId: SectionId): number {
  const assignmentIds = new Set(
    Object.values(gb.assignments)
      .filter((a) => a.sectionId === sectionId)
      .map((a) => a.id),
  )
  const benchmarkIds = new Set(
    Object.values(gb.benchmarks)
      .filter((b) => b.sectionId === sectionId)
      .map((b) => b.id),
  )
  const windowIds = new Set(
    Object.values(gb.benchmarkWindows)
      .filter((w) => benchmarkIds.has(w.benchmarkId))
      .map((w) => w.id),
  )
  return (
    Object.values(gb.scores).filter((s) => assignmentIds.has(s.assignmentId)).length +
    Object.values(gb.benchmarkResults).filter((r) => windowIds.has(r.windowId)).length
  )
}

// Whether a map holds anything, without building an array of every key it has. The
// score map is the biggest thing in the document and gets asked this on every render.
export function hasAny(map: Record<string, unknown>): boolean {
  for (const _ in map) return true
  return false
}
