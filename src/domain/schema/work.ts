import { z } from 'zod'

import { CalendarDate, Instant } from '../dates'
import {
  AssignmentId,
  CategoryId,
  CopyGroupId,
  ScaleId,
  ScoreKey,
  SectionId,
  StandardId,
  StudentId,
  SubjectId,
} from '../ids'
import { NonEmptyString, SortOrder } from './common'
import { ExternalSource } from './source'

// How an assignment is scored. The score value is interpreted through this.
export const ScoreType = z.discriminatedUnion('kind', [
  // value is points earned, 0..total (extra credit may exceed total)
  z.object({ kind: z.literal('points'), total: z.number().gt(0) }),
  // value is a percent 0..1
  z.object({ kind: z.literal('percent') }),
  // value is a level index into the scale, 0..levels.length - 1
  z.object({ kind: z.literal('masteryLevel'), scaleId: ScaleId }),
  // value is 1 for complete, 0 for incomplete
  z.object({ kind: z.literal('completeIncomplete') }),
])
export type ScoreType = z.infer<typeof ScoreType>

export const Assignment = z.object({
  id: AssignmentId,
  sectionId: SectionId,
  subjectId: SubjectId,
  title: NonEmptyString,
  description: z.string().optional(),
  assignedDate: CalendarDate.optional(),
  dueDate: CalendarDate,
  scoreType: ScoreType,
  categoryId: CategoryId,
  // Every standard must belong to subjectId; enforced on the gradebook.
  standardIds: z.array(StandardId),
  countsTowardGrade: z.boolean(),
  extraCredit: z.boolean(),
  // Set when the same work is kept in more than one class, and shared by every copy of
  // it. Absent means this assignment is in one class only.
  //
  // A group rather than a pointer at the original: editing any copy edits them all, and
  // an original that could be deleted on its own would leave the rest pointing at a row
  // that is not there.
  copyGroupId: CopyGroupId.optional(),
  // Set when this assignment arrived from a Google Classroom export, so a later export
  // of the same class updates it rather than adding a second copy. Unique within a
  // class; enforced on the gradebook.
  source: ExternalSource.optional(),
  sortOrder: SortOrder,
  createdAt: Instant,
})
export type Assignment = z.infer<typeof Assignment>

// Scored, missing, or excused. Late is a separate flag because a late paper still
// has a score. A student with no row for an assignment has not been graded yet.
//
// outOf is what this paper was marked out of, when that is not what the column is marked
// out of: one student sits a shorter version, or a percent is entered as the marks that
// made it. Absent means the assignment's own total, which is the ordinary case and what
// every score written before this field existed means.
//
// What it does differs by how the assignment is scored, and the difference is the
// difference between the two ways rather than an inconsistency. In points it is the
// denominator, so 4/5 in a column out of 10 earned four of a possible five and counts for
// less. In percent it is the marks behind a figure that already stands on its own, so it
// is shown and remembered but cannot move a grade: percent is the way of scoring where
// every assignment counts the same however many marks it was out of.
export const ScoreStatus = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('scored'),
    value: z.number().min(0),
    outOf: z.number().gt(0).optional(),
  }),
  z.object({ kind: z.literal('missing') }),
  z.object({ kind: z.literal('excused') }),
])
export type ScoreStatus = z.infer<typeof ScoreStatus>

export const Score = z.object({
  key: ScoreKey,
  studentId: StudentId,
  assignmentId: AssignmentId,
  status: ScoreStatus,
  late: z.boolean(),
  comment: z.string().optional(),
  updatedAt: Instant,
})
export type Score = z.infer<typeof Score>
