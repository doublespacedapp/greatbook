import { type CalendarDate, type DateRange, everyDate } from '../dates'
import type { AssignmentId, SectionId, StandardId, StudentId, SubjectId } from '../ids'
import { assignmentInRange, assignmentsForSection } from '../query'
import type { Gradebook } from '../schema'
import { assignmentSummary } from './assignment-summary'
import { categoryCounts } from './normalize'
import { type Contribution, countsForStandard, standardRollup } from './standard-rollup'

export type TrendPoint = {
  assignmentId: AssignmentId
  title: string
  dueDate: CalendarDate
  value: number
}

export type ClassTrendInput = {
  sectionId: SectionId
  range?: DateRange | undefined
  // One of these narrows which assignments count. Neither means every assignment.
  standardId?: StandardId | undefined
  subjectId?: SubjectId | undefined
}

// Class mean fraction per assignment in due-date order. Assignments with no scored
// work are skipped so the line has no invented zeros.
export function classTrend(gb: Gradebook, input: ClassTrendInput): TrendPoint[] {
  const points: TrendPoint[] = []
  for (const a of assignmentsForSection(gb, input.sectionId)) {
    if (!assignmentInRange(a, input.range ?? everyDate)) continue
    if (!a.countsTowardGrade || a.extraCredit) continue
    if (!categoryCounts(gb.categories[a.categoryId])) continue
    if (input.standardId !== undefined && !countsForStandard(gb, a, input.standardId)) continue
    if (input.subjectId !== undefined && a.subjectId !== input.subjectId) continue
    const summary = assignmentSummary(gb, a.id)
    if (summary?.mean === undefined) continue
    points.push({ assignmentId: a.id, title: a.title, dueDate: a.dueDate, value: summary.mean })
  }
  return points
}

export type StudentTrendInput = {
  studentId: StudentId
  standardId: StandardId
  sectionId?: SectionId | undefined
  range?: DateRange | undefined
}

// The running level for one student on one standard: the rollup's own series.
export function studentTrend(gb: Gradebook, input: StudentTrendInput): TrendPoint[] {
  const rollup = standardRollup(gb, input)
  if (rollup.kind === 'noEvidence') return []
  return rollup.contributing.map((c: Contribution) => ({
    assignmentId: c.assignmentId,
    title: c.title,
    dueDate: c.dueDate,
    value: c.running,
  }))
}
