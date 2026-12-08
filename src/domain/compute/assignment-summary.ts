import { grading } from '@/copy'

import type { AssignmentId } from '../ids'
import { enrollmentsForSection, scoreFor } from '../query'
import type { Gradebook, Score, Student } from '../schema'
import { lateDeduction, scoredFraction } from './normalize'

export type DistributionBin = { label: string; min: number; max: number; count: number }

export type AssignmentSummary = {
  assignmentId: AssignmentId
  enrolled: number
  scored: number
  missing: number
  excused: number
  notGraded: number
  late: number
  // Over scored work only, as fractions.
  mean: number | undefined
  median: number | undefined
  // Mean earned points for points assignments, the number teachers expect in the
  // class average row.
  //
  // Undefined as well when any paper in the column was marked out of a total of its own,
  // because then there is no one number it could be the average of: four out of five and
  // eight out of ten average to six, which is out of nothing at all. The column falls back
  // to the average percent, which stays true whatever each paper was out of.
  meanEarned: number | undefined
  distribution: DistributionBin[]
}

export const DISTRIBUTION_BINS: readonly { label: string; min: number; max: number }[] = [
  { label: grading.distribution.below60, min: 0, max: 0.6 },
  { label: grading.distribution.sixties, min: 0.6, max: 0.7 },
  { label: grading.distribution.seventies, min: 0.7, max: 0.8 },
  { label: grading.distribution.eighties, min: 0.8, max: 0.9 },
  { label: grading.distribution.nineties, min: 0.9, max: Infinity },
]

// Several assignments' bins added together, each scored paper counted once, so the
// histogram of three quizzes is every quiz paper in the class rather than an average of
// averages.
export function pooledDistribution(summaries: readonly AssignmentSummary[]): DistributionBin[] {
  return DISTRIBUTION_BINS.map((b, i) => ({
    ...b,
    count: summaries.reduce((sum, s) => sum + (s.distribution[i]?.count ?? 0), 0),
  }))
}

export type AssignmentScoreRow = { student: Student; score: Score | undefined }

// Who this assignment was given to, in roster order, with what each of them got.
//
// The same students assignmentSummary counts, chosen by the same rule, because the two
// are read together: the list opens from the row whose "scores in 18 of 22" it has to
// agree with, and a list built from a different roster would contradict the number
// directly above it.
export function assignmentScoreRows(
  gb: Gradebook,
  assignmentId: AssignmentId,
): AssignmentScoreRow[] {
  const assignment = gb.assignments[assignmentId]
  if (assignment === undefined) return []
  return enrolledFor(gb, assignmentId)
    .map((e) => ({
      student: gb.students[e.studentId],
      score: scoreFor(gb, e.studentId, assignmentId),
    }))
    .filter((r): r is AssignmentScoreRow => r.student !== undefined)
}

// Active students who were in the class by the day the work was due. A student who
// enrolled in March is not marked down for a paper collected in October.
function enrolledFor(gb: Gradebook, assignmentId: AssignmentId) {
  const assignment = gb.assignments[assignmentId]
  if (assignment === undefined) return []
  return enrollmentsForSection(gb, assignment.sectionId).filter(
    (e) =>
      e.status.kind === 'active' &&
      (e.startDate === undefined || e.startDate <= assignment.dueDate),
  )
}

export function assignmentSummary(
  gb: Gradebook,
  assignmentId: AssignmentId,
): AssignmentSummary | undefined {
  const assignment = gb.assignments[assignmentId]
  if (assignment === undefined) return undefined
  const enrollments = enrolledFor(gb, assignmentId)
  // The class average sits directly under the column it averages, so it counts what those
  // cells count: a docked late paper contributes what it now counts for, not what it
  // earned. A summary that read the typed values would contradict the numbers above it.
  const policy = gb.sections[assignment.sectionId]?.gradingPolicy
  const fractions: number[] = []
  const earnedValues: number[] = []
  let missing = 0
  let excused = 0
  let notGraded = 0
  let late = 0
  let ownTotals = false
  for (const e of enrollments) {
    const score = scoreFor(gb, e.studentId, assignmentId)
    if (score === undefined) {
      notGraded += 1
      continue
    }
    if (score.late) late += 1
    switch (score.status.kind) {
      case 'scored': {
        const value =
          policy === undefined
            ? score.status.value
            : (lateDeduction(score, assignment, policy.latePenalty)?.adjusted ?? score.status.value)
        fractions.push(scoredFraction(value, assignment.scoreType, gb.scales, score.status.outOf))
        earnedValues.push(value)
        // A paper marked out of its own total, which is what stops the column having one
        // average in points. See meanEarned below.
        if (score.status.outOf !== undefined) ownTotals = true
        break
      }
      case 'missing':
        missing += 1
        break
      case 'excused':
        excused += 1
        break
      default: {
        const never: never = score.status
        throw new Error(`Unhandled status ${String(never)}`)
      }
    }
  }
  const bins = DISTRIBUTION_BINS.map((b) => ({ ...b, count: 0 }))
  for (const f of fractions) {
    const bin = bins.find((b) => f >= b.min && f < b.max)
    if (bin !== undefined) bin.count += 1
  }
  return {
    assignmentId,
    enrolled: enrollments.length,
    scored: fractions.length,
    missing,
    excused,
    notGraded,
    late,
    mean:
      fractions.length === 0 ? undefined : fractions.reduce((a, b) => a + b, 0) / fractions.length,
    median: median(fractions),
    meanEarned:
      earnedValues.length === 0 || ownTotals
        ? undefined
        : earnedValues.reduce((a, b) => a + b, 0) / earnedValues.length,
    distribution: bins,
  }
}

function median(values: number[]): number | undefined {
  if (values.length === 0) return undefined
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const lo = sorted[mid - 1]
  const hi = sorted[mid]
  if (hi === undefined) return undefined
  return sorted.length % 2 === 0 && lo !== undefined ? (lo + hi) / 2 : hi
}
