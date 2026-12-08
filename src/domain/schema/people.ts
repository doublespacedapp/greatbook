import { z } from 'zod'

import { CalendarDate, Instant } from '../dates'
import { EnrollmentId, SectionId, StudentId } from '../ids'
import { NonEmptyString, SortOrder } from './common'
import { ExternalSource } from './source'

export const Student = z.object({
  id: StudentId,
  firstName: NonEmptyString,
  // Middle name or names; shown in Setup, not in the grid.
  middleName: z.string().trim().optional(),
  // May be empty: a roster line with a single word keeps it as the first name.
  lastName: z.string().trim(),
  preferredName: NonEmptyString.optional(),
  externalId: NonEmptyString.optional(),
  // Set when this student arrived from a Google Classroom export, so a later export of
  // the same class finds them again rather than adding them twice. Distinct from
  // externalId above, which is for the number the office gave the teacher.
  source: ExternalSource.optional(),
  notes: z.string().optional(),
  createdAt: Instant,
})
export type Student = z.infer<typeof Student>

export const EnrollmentStatus = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('active') }),
  z.object({ kind: z.literal('withdrawn'), date: CalendarDate }),
  z.object({ kind: z.literal('transferred'), date: CalendarDate }),
])
export type EnrollmentStatus = z.infer<typeof EnrollmentStatus>

// A student's membership in one section. Lives on the link, not the student, so a
// student can leave one class and stay in another. Assignments due before startDate
// are treated as excused for this student.
export const Enrollment = z.object({
  id: EnrollmentId,
  sectionId: SectionId,
  studentId: StudentId,
  status: EnrollmentStatus,
  startDate: CalendarDate.optional(),
  sortOrder: SortOrder,
})
export type Enrollment = z.infer<typeof Enrollment>
