import { type CalendarDate, type DateRange, everyDate } from '../dates'
import type { AssignmentId, SectionId, StandardId, StudentId } from '../ids'
import {
  assignmentInRange,
  assignmentsForSection,
  byAssignmentOrder,
  enrollmentFor,
  scoreFor,
} from '../query'
import type { Assignment, Gradebook, GradingPolicy, Scale, ScaleLevel } from '../schema'
import { ancestorsOf, withDescendants } from '../standards-tree'
import { normalizeScore } from './normalize'
import { matchLevel } from './rounding'

export type Contribution = {
  assignmentId: AssignmentId
  title: string
  dueDate: CalendarDate
  percent: number
  // The rollup value after this contribution, in order.
  running: number
}

export type StandardRollup =
  | { kind: 'noEvidence' }
  | {
      kind: 'rollup'
      percent: number
      level: ScaleLevel | undefined
      // The scale the level came from, so callers can show its number and label.
      scale: Scale | undefined
      n: number
      contributing: Contribution[]
    }

export type StandardRollupInput = {
  studentId: StudentId
  standardId: StandardId
  // Limit to one section; otherwise every section the student is in.
  sectionId?: SectionId | undefined
  range?: DateRange | undefined
  // The work to consider, where the caller has already narrowed it to this standard.
  //
  // For a caller asking about one child this is not worth passing: the section's list is
  // cached and filtering it once is nothing. It is for the caller that asks about every
  // child against every standard -- the Explore dataset does, which is thirty by a hundred
  // and fifty -- because the filter below depends on the standard and the dates and not on
  // the child, so without this the same walk of the class's whole year of work is repeated
  // once per child.
  //
  // Narrowed further here all the same, rather than trusted. The rules about extra credit
  // and the date range stay in one place, and a caller can only ever hand over a smaller
  // list to apply them to.
  candidates?: readonly Assignment[] | undefined
}

// Every piece of a class's work, filed under each standard it counts for, for a caller
// that is about to ask about the same standards once per child. That is each standard it
// is tagged with and every standard above those, so an assignment tagged with a standard
// three levels down is under all three. It is under each of them once, however many of
// its tags sit beneath the same parent.
export function workByStandard(
  gb: Gradebook,
  sectionId: SectionId,
): ReadonlyMap<StandardId, Assignment[]> {
  const byStandard = new Map<StandardId, Assignment[]>()
  for (const assignment of assignmentsForSection(gb, sectionId)) {
    const countsFor = new Set<StandardId>()
    for (const standardId of assignment.standardIds) {
      countsFor.add(standardId)
      for (const above of ancestorsOf(gb.standards, standardId)) countsFor.add(above)
    }
    for (const standardId of countsFor) {
      const already = byStandard.get(standardId)
      if (already === undefined) byStandard.set(standardId, [assignment])
      else already.push(assignment)
    }
  }
  return byStandard
}

// Whether a piece of work counts for a standard: it is tagged with that standard, or with
// anything under it. One test, asked of the assignment, so work tagged with a standard and
// with its parent, or with two standards under one parent, still counts for the parent
// once.
export function countsForStandard(
  gb: Gradebook,
  assignment: Pick<Assignment, 'standardIds'>,
  standardId: StandardId,
): boolean {
  if (assignment.standardIds.length === 0) return false
  const branch = withDescendants(gb.standards, standardId)
  return assignment.standardIds.some((id) => branch.has(id))
}

// Standards rollups answer "what can this student do". Each assignment counts once
// as a fraction regardless of its size, extra credit is left out, and missing work
// is excluded by default. The level is the average of that work; narrowing to a
// grading period narrows the level with it. The fold emits its running value, so
// trends need no second computation.
//
// A standard's work is everything tagged with it or with anything under it, so a standard
// that holds others reads as the average of the whole branch.
export function standardRollup(gb: Gradebook, input: StandardRollupInput): StandardRollup {
  // Narrow to the class first, through the list that is already built and cached,
  // rather than reading every assignment in the gradebook four times over.
  const candidates =
    input.candidates ??
    (input.sectionId === undefined
      ? Object.values(gb.assignments).sort(byAssignmentOrder)
      : assignmentsForSection(gb, input.sectionId))
  const branch = withDescendants(gb.standards, input.standardId)
  const assignments = candidates.filter(
    (a) =>
      !a.extraCredit &&
      a.standardIds.some((id) => branch.has(id)) &&
      assignmentInRange(a, input.range ?? everyDate),
  )

  const percents: { assignment: Assignment; percent: number }[] = []
  let policy: GradingPolicy | undefined
  for (const assignment of assignments) {
    const section = gb.sections[assignment.sectionId]
    if (section === undefined) continue
    policy ??= section.gradingPolicy
    const enrollment = enrollmentFor(gb, input.studentId, assignment.sectionId)
    if (enrollment === undefined) continue
    const normalized = normalizeScore(scoreFor(gb, input.studentId, assignment.id), assignment, {
      policy: section.gradingPolicy,
      enrollmentStart: enrollment.startDate,
      scales: gb.scales,
      categories: gb.categories,
    })
    if (normalized.kind === 'percent') percents.push({ assignment, percent: normalized.percent })
  }

  if (percents.length === 0 || policy === undefined) return { kind: 'noEvidence' }

  const running = aggregateSeries(percents.map((p) => p.percent))
  const contributing: Contribution[] = percents.map((p, i) => ({
    assignmentId: p.assignment.id,
    title: p.assignment.title,
    dueDate: p.assignment.dueDate,
    percent: p.percent,
    running: running[i] ?? p.percent,
  }))
  const percent = running[running.length - 1] ?? 0
  const scale = policy.masteryScaleId === undefined ? undefined : gb.scales[policy.masteryScaleId]
  return {
    kind: 'rollup',
    percent,
    level: scale === undefined ? undefined : matchLevel(scale, percent, policy.rounding),
    scale,
    n: percents.length,
    contributing,
  }
}

// The running average after each score, in order. Which scores are included is the
// caller's grading period filter, so a level says how a student is doing in the
// period on view rather than over the whole year.
export function aggregateSeries(values: readonly number[]): number[] {
  const out: number[] = []
  let sum = 0
  values.forEach((v, i) => {
    sum += v
    out.push(sum / (i + 1))
  })
  return out
}
