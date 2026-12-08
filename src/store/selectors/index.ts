import {
  type AssignmentScoreRow,
  type CourseGrade,
  type ReportCardSummary,
  type StandardRollup,
  assignmentScoreRows,
  assignmentSummary,
  courseGrade,
  reportCardSummary,
  standardRollup,
} from '@/domain/compute'
import type {
  AssignmentId,
  SectionId,
  StandardId,
  StudentId,
  SubjectId,
  ReportId,
} from '@/domain/ids'
import { type DateRange, everyDate } from '@/domain/dates'
import { assignmentInRange, assignmentsForSection, enrollmentsForSection } from '@/domain/query'
import { descendantsOf, inTreeOrder, withDescendants } from '@/domain/standards-tree'
import type {
  Assignment,
  Enrollment,
  Gradebook,
  Scale,
  Section,
  Report,
  Standard,
  Student,
  Subject,
  Term,
} from '@/domain/schema'

import { memoizeByGradebook } from './memo'

export { memoizeByGradebook }

export const selectSections = memoizeByGradebook((gb: Gradebook): Section[] =>
  Object.values(gb.sections).sort((a, b) => a.sortOrder - b.sortOrder),
)

// Grading periods belong to a class, so every list of them is asked for by class -- the
// same as standards, categories and scales below.
export const selectTerms = memoizeByGradebook((gb: Gradebook, sectionId: SectionId): Term[] =>
  Object.values(gb.terms)
    .filter((t) => t.sectionId === sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder),
)

// Standards, categories, and scales belong to a class, so every list of them is
// asked for by class.
//
// Standards come back as the tree reads: each one followed by what sits under it. Every
// list of them is drawn from here, so a picker, a filter and the setup screen put the same
// standard in the same place.
export const selectStandards = memoizeByGradebook((gb: Gradebook, sectionId: SectionId) =>
  inTreeOrder(Object.values(gb.standards).filter((s) => s.sectionId === sectionId)).map(
    (row) => row.standard,
  ),
)

export const selectCategories = memoizeByGradebook((gb: Gradebook, sectionId: SectionId) =>
  Object.values(gb.categories)
    .filter((c) => c.sectionId === sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder),
)

export const selectScales = memoizeByGradebook((gb: Gradebook, sectionId: SectionId) =>
  Object.values(gb.scales).filter((s) => s.sectionId === sectionId),
)

// The scale a class marks levels on, and the one it turns percents into letters with.
export function masteryScaleFor(gb: Gradebook, section: Section): Scale | undefined {
  const id = section.gradingPolicy.masteryScaleId
  return id === undefined ? undefined : gb.scales[id]
}

export function letterScaleFor(gb: Gradebook, section: Section): Scale | undefined {
  const id = section.gradingPolicy.letterScaleId
  return id === undefined ? undefined : gb.scales[id]
}

// The class's standards that have work tagged with them, or with something under
// them, so a filter never offers a standard that would empty the screen.
export const selectTaggedStandards = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId): Standard[] => {
    const tagged = new Set(assignmentsForSection(gb, sectionId).flatMap((a) => a.standardIds))
    return selectStandards(gb, sectionId).filter(
      (s) => tagged.has(s.id) || descendantsOf(gb.standards, s.id).some((d) => tagged.has(d)),
    )
  },
)

// The subjects a class teaches.
export const selectSubjectsForSection = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId): Subject[] =>
    Object.values(gb.subjects)
      .filter((s) => s.sectionId === sectionId)
      .sort((a, b) => a.sortOrder - b.sortOrder),
)

export type RosterRow = { student: Student; enrollment: Enrollment }

// Active students in roster order, then withdrawn ones at the end.
export const selectRoster = memoizeByGradebook((gb: Gradebook, sectionId: SectionId): RosterRow[] =>
  enrollmentsForSection(gb, sectionId)
    .map((enrollment) => ({ enrollment, student: gb.students[enrollment.studentId] }))
    .filter((r): r is RosterRow => r.student !== undefined)
    .sort((a, b) => {
      const aActive = a.enrollment.status.kind === 'active' ? 0 : 1
      const bActive = b.enrollment.status.kind === 'active' ? 0 : 1
      return aActive - bActive || a.enrollment.sortOrder - b.enrollment.sortOrder
    }),
)

// What a single-select filter dropdown holds when it is not filtering. A filter itself
// uses null; this is the string a Select needs, since a Select cannot hold an empty value.
// The filters a teacher can choose several things in have no need of it: their empty list
// is already the unnarrowed answer.
export const ALL = 'all'

// Whether a record's value survives a filter. Nothing chosen narrows nothing, and several
// things chosen mean any of them: a teacher naming two children is asking one question
// about both, not two questions.
export const narrowedTo = <T>(chosen: readonly T[] | undefined, value: T): boolean =>
  chosen === undefined || chosen.length === 0 || chosen.includes(value)

// The same, for a record that holds several values of its own -- a behavior record names
// however many behaviors it names. It survives if any of its own is any of the chosen.
export const narrowedToAny = <T>(chosen: readonly T[] | undefined, values: readonly T[]): boolean =>
  chosen === undefined || chosen.length === 0 || values.some((value) => chosen.includes(value))

export type AssignmentFilter = {
  // Which days the screen is narrowed to. Absent means every date, the same as a range
  // with neither end set.
  range?: DateRange | undefined
  // Absent or empty means every one of them, which is what the empty list the filters
  // store means. Optional rather than required because several callers narrow by none of
  // these and pass nothing at all.
  subjectIds?: readonly SubjectId[] | undefined
  standardIds?: readonly StandardId[] | undefined
  categoryIds?: readonly string[] | undefined
}

// A standard filter matches the standard itself and everything nested under it, so
// filtering by a group shows every assignment tagged with one of its standards. Several
// chosen standards are the union of their subtrees: a group and an unrelated leaf both
// match, and overlapping subtrees are counted once.
export const selectAssignments = memoizeByGradebook(
  (gb: Gradebook, sectionId: SectionId, filter: AssignmentFilter): Assignment[] => {
    const standardIds = filter.standardIds ?? []
    const wanted =
      standardIds.length === 0
        ? undefined
        : new Set(standardIds.flatMap((id) => [...withDescendants(gb.standards, id)]))
    const range = filter.range ?? everyDate
    return assignmentsForSection(gb, sectionId).filter(
      (a) =>
        assignmentInRange(a, range) &&
        narrowedTo(filter.subjectIds, a.subjectId) &&
        (wanted === undefined || a.standardIds.some((id) => wanted.has(id))) &&
        narrowedTo(filter.categoryIds, a.categoryId),
    )
  },
)

export const selectCourseGrade = memoizeByGradebook(
  (
    gb: Gradebook,
    studentId: StudentId,
    sectionId: SectionId,
    subjectId: SubjectId | null,
    range: DateRange,
  ): CourseGrade =>
    courseGrade(gb, {
      studentId,
      sectionId,
      subjectId: subjectId ?? undefined,
      range,
    }),
)

export const selectStandardRollup = memoizeByGradebook(
  (
    gb: Gradebook,
    studentId: StudentId,
    standardId: StandardId,
    sectionId: SectionId | null,
    range: DateRange,
  ): StandardRollup =>
    standardRollup(gb, {
      studentId,
      standardId,
      sectionId: sectionId ?? undefined,
      range,
    }),
)

export const selectAssignmentSummary = memoizeByGradebook(
  (gb: Gradebook, assignmentId: AssignmentId) => assignmentSummary(gb, assignmentId),
)

// Every student's score on one assignment, for the row that opens to show them.
export const selectAssignmentScores = memoizeByGradebook(
  (gb: Gradebook, assignmentId: AssignmentId): AssignmentScoreRow[] =>
    assignmentScoreRows(gb, assignmentId),
)

export const selectReportCard = memoizeByGradebook(
  (gb: Gradebook, studentId: StudentId, reportId: ReportId): ReportCardSummary =>
    reportCardSummary(gb, studentId, reportId),
)

// Which children's cards for one report are finished.
//
// A set, worked out in one pass, because the alternative is what the report card view was
// doing: gb.reportCards has no index by report, so the view swept the whole map once to
// count how many were done and once more for every child in the list it drew. Thirty
// children meant sixty-one sweeps of a map holding a card per child per report, on every
// render -- and the filter box above the list is local state, so every keystroke in it
// paid for all of them.
export const selectFinalizedFor = memoizeByGradebook(
  (gb: Gradebook, reportId: ReportId): ReadonlySet<StudentId> => {
    const done = new Set<StudentId>()
    for (const card of Object.values(gb.reportCards))
      if (card.reportId === reportId && card.finalizedAt !== undefined) done.add(card.studentId)
    return done
  },
)

// The reports a class issues, in the order the teacher put them in.
export const selectReports = memoizeByGradebook((gb: Gradebook, sectionId: SectionId): Report[] =>
  Object.values(gb.reports)
    .filter((r) => r.sectionId === sectionId)
    .sort((a, b) => a.sortOrder - b.sortOrder),
)

// The class's grading period whose dates contain today, else the last one that started
// before today, else its first.
//
// By class, because grading periods are. Two classes on different calendars are in
// different periods on the same morning, which is the whole reason they each keep a set.
export function selectCurrentTerm(
  gb: Gradebook,
  sectionId: SectionId,
  today: string,
): Term | undefined {
  const terms = selectTerms(gb, sectionId)
  return (
    terms.find((t) => t.startDate <= today && today <= t.endDate) ??
    [...terms].reverse().find((t) => t.startDate <= today) ??
    terms[0]
  )
}
export * from './grid'
export * from './benchmarks'
export * from './behaviors'
export * from './contacts'
export * from './schedule'
export * from './lists'
export * from './plan'
export * from './explore'
