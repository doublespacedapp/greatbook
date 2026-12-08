import type { CalendarDate, Instant } from '@/domain/dates'
import { nextSortOrder } from '@/domain/order'
import { type SectionId, type StudentId, newId } from '@/domain/ids'
import type { Enrollment, Student } from '@/domain/schema'
import { removeBehaviorRecordsForStudent } from './behaviors'
import { removeContactRecordsForStudent } from './contacts'
import { removeBenchmarkResultsForStudent } from './benchmarks'
import { removeStudentFromLists } from './lists'
import { removeStudentFromSchedule } from './schedule'
import { type Draft, touch } from './shared'

// Students, and their place in a class.

export type NewStudent = {
  firstName: string
  middleName?: string | undefined
  lastName: string
  preferredName?: string
  externalId?: string
}

export function addStudents(
  gb: Draft,
  sectionId: SectionId,
  students: NewStudent[],
  at: Instant,
): StudentId[] {
  const ids: StudentId[] = []
  let order = nextSortOrder(
    Object.fromEntries(Object.entries(gb.enrollments).filter(([, e]) => e.sectionId === sectionId)),
  )
  for (const s of students) {
    const student: Student = {
      id: newId.student(),
      firstName: s.firstName,
      lastName: s.lastName,
      createdAt: at,
      ...(s.middleName === undefined || s.middleName === '' ? {} : { middleName: s.middleName }),
      ...(s.preferredName === undefined ? {} : { preferredName: s.preferredName }),
      ...(s.externalId === undefined ? {} : { externalId: s.externalId }),
    }
    gb.students[student.id] = student
    const enrollment: Enrollment = {
      id: newId.enrollment(),
      sectionId,
      studentId: student.id,
      status: { kind: 'active' },
      sortOrder: order,
    }
    order += 1
    gb.enrollments[enrollment.id] = enrollment
    ids.push(student.id)
  }
  touch(gb, at)
  return ids
}

export function updateStudent(
  gb: Draft,
  studentId: StudentId,
  patch: Partial<Omit<Student, 'id' | 'createdAt'>>,
  at: Instant,
): void {
  const student = gb.students[studentId]
  if (student === undefined) return
  Object.assign(student, patch)
  touch(gb, at)
}

export function enrollStudent(
  gb: Draft,
  sectionId: SectionId,
  studentId: StudentId,
  at: Instant,
  startDate?: CalendarDate,
): void {
  const exists = Object.values(gb.enrollments).some(
    (e) => e.sectionId === sectionId && e.studentId === studentId,
  )
  if (exists) return
  const enrollment: Enrollment = {
    id: newId.enrollment(),
    sectionId,
    studentId,
    status: { kind: 'active' },
    sortOrder: nextSortOrder(
      Object.fromEntries(
        Object.entries(gb.enrollments).filter(([, e]) => e.sectionId === sectionId),
      ),
    ),
    ...(startDate === undefined ? {} : { startDate }),
  }
  gb.enrollments[enrollment.id] = enrollment
  touch(gb, at)
}

export function setEnrollmentStatus(
  gb: Draft,
  sectionId: SectionId,
  studentId: StudentId,
  status: Enrollment['status'],
  at: Instant,
): void {
  const enrollment = Object.values(gb.enrollments).find(
    (e) => e.sectionId === sectionId && e.studentId === studentId,
  )
  if (enrollment === undefined) return
  enrollment.status = status
  touch(gb, at)
}

// Removes the student from one section. Scores on that section's assignments go too.
// If the student is in no other section, the student record is removed as well.
export function removeStudentFromSection(
  gb: Draft,
  sectionId: SectionId,
  studentId: StudentId,
  at: Instant,
): void {
  for (const [id, e] of Object.entries(gb.enrollments)) {
    if (e.sectionId === sectionId && e.studentId === studentId) delete gb.enrollments[id]
  }
  for (const [key, score] of Object.entries(gb.scores)) {
    if (
      score.studentId === studentId &&
      gb.assignments[score.assignmentId]?.sectionId === sectionId
    )
      delete gb.scores[key]
  }
  removeBenchmarkResultsForStudent(gb, sectionId, studentId)
  removeBehaviorRecordsForStudent(gb, sectionId, studentId)
  removeContactRecordsForStudent(gb, sectionId, studentId)
  removeStudentFromSchedule(gb, sectionId, studentId)
  removeStudentFromLists(gb, sectionId, studentId)
  const stillEnrolled = Object.values(gb.enrollments).some((e) => e.studentId === studentId)
  if (!stillEnrolled) {
    delete gb.students[studentId]
    for (const [id, rc] of Object.entries(gb.reportCards))
      if (rc.studentId === studentId) delete gb.reportCards[id]
  }
  touch(gb, at)
}

export function reorderRoster(
  gb: Draft,
  sectionId: SectionId,
  orderedStudentIds: StudentId[],
  at: Instant,
): void {
  orderedStudentIds.forEach((studentId, i) => {
    const e = Object.values(gb.enrollments).find(
      (x) => x.sectionId === sectionId && x.studentId === studentId,
    )
    if (e !== undefined) e.sortOrder = i
  })
  touch(gb, at)
}
