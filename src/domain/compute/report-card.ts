import { type CalendarDate, type DateRange, inRange } from '../dates'
import type { BenchmarkWindowId, ReportId, SectionId, StudentId, SubjectId } from '../ids'
import { isTabOn } from '../tabs'
import { assignmentsForSection, sectionsForStudent } from '../query'
import type {
  Assignment,
  Benchmark,
  BenchmarkBand,
  Gradebook,
  Standard,
  Subject,
  SubjectSnapshot,
} from '../schema'
import {
  bandFor,
  bandsFor,
  benchmarkResultFor,
  benchmarksForSection,
  windowsForBenchmark,
} from './benchmark'
import { type CourseGrade, courseGrade } from './course-grade'
import { levelText } from './rounding'
import { ancestorsOf } from '../standards-tree'
import { type StandardRollup, standardRollup } from './standard-rollup'

export type ReportCardStandard = {
  standard: Standard
  rollup: StandardRollup
}

export type ReportCardBenchmarkSitting = {
  windowId: BenchmarkWindowId
  label: string
  givenDate: CalendarDate
  // Absent when the student was not assessed in that window.
  score: number | undefined
  band: BenchmarkBand | undefined
}

export type ReportCardBenchmark = {
  benchmark: Benchmark
  sittings: ReportCardBenchmarkSitting[]
}

export type ReportCardSubjectSummary = {
  subject: Subject
  grade: CourseGrade
  standards: ReportCardStandard[]
  // Shown beside the subject and counted toward nothing.
  benchmarks: ReportCardBenchmark[]
}

export type ReportCardSummary = {
  studentId: StudentId
  reportId: ReportId
  subjects: ReportCardSubjectSummary[]
}

// Everything a report card shows for one student on one report: per subject, the course
// grade over that subject's work in the report's dates, and a level for each standard that
// has evidence or that any assignment in those dates was tagged with.
export function reportCardSummary(
  gb: Gradebook,
  studentId: StudentId,
  reportId: ReportId,
): ReportCardSummary {
  // A card covers the report's dates. The report is the thing a teacher named and dated,
  // and a card is one student's copy of it.
  //
  // A card for a report the class no longer has shows nothing, rather than every assignment
  // ever set. A range with both ends open means "everything" everywhere else in the app,
  // and that is exactly the wrong answer to put on a report card.
  const report = gb.reports[reportId]
  if (report === undefined) return { studentId, reportId, subjects: [] }
  const range: DateRange = { start: report.startDate, end: report.endDate }

  const sections = sectionsForStudent(gb, studentId)
  // One pass, grouped by the three things every question below asks about.
  const workByClassAndSubject = new Map<string, Assignment[]>()
  for (const section of sections)
    for (const assignment of assignmentsForSection(gb, section.id)) {
      if (!inRange(range, assignment.dueDate)) continue
      const key = `${section.id}|${assignment.subjectId}`
      // Pushed onto the list already under the key rather than a copy of it set back.
      // Copying made one pass over a subject's term of work cost a copy per assignment,
      // which is the whole list rebuilt sixty times for sixty pieces of work.
      const already = workByClassAndSubject.get(key)
      if (already === undefined) workByClassAndSubject.set(key, [assignment])
      else already.push(assignment)
    }
  const workIn = (sectionId: SectionId, subjectId: SubjectId) =>
    workByClassAndSubject.get(`${sectionId}|${subjectId}`) ?? []
  const subjects: ReportCardSubjectSummary[] = []

  // A card covers a term, and a screener is read across the year, so the sittings a card
  // shows are the ones already given by the time the report ends. That puts the autumn
  // screener on the spring card, where a teacher wants to see the progress, and keeps a
  // spring screener off the autumn card, where it has not happened yet.
  const asOf = report.endDate
  const benchmarksByClassAndSubject = new Map<string, ReportCardBenchmark[]>()
  for (const section of sections) {
    // A tab the class has switched off keeps its section off the card, which is the same
    // answer Behaviors and Contacts give in report-card-view.tsx: a teacher who has put a
    // tab away is not asking to go on reading it back in print.
    //
    // Hidden, never cleared. Every screener, window and result stays exactly where it is
    // in the gradebook, and switching the tab back on brings the whole section back with
    // its history intact -- which is what makes this safe to do from a switch rather than
    // behind a confirmation. The same is true of the two tabs beside it.
    if (!isTabOn(section, 'benchmarks')) continue
    for (const benchmark of benchmarksForSection(gb, section.id)) {
      const sittings = windowsForBenchmark(gb, benchmark.id)
        .filter((w) => w.givenDate <= asOf)
        .map((w) => {
          const result = benchmarkResultFor(gb, studentId, w.id)
          return {
            windowId: w.id,
            label: w.label,
            givenDate: w.givenDate,
            score: result?.score,
            band: result === undefined ? undefined : bandFor(bandsFor(benchmark, w), result.score),
          }
        })
      // A test the student was never assessed on says nothing about them, so it is left
      // off their card rather than printed empty.
      if (!sittings.some((x) => x.score !== undefined)) continue
      const key = `${section.id}|${benchmark.subjectId}`
      // Pushed rather than copied, for the reason the work above gives.
      const already = benchmarksByClassAndSubject.get(key)
      if (already === undefined) benchmarksByClassAndSubject.set(key, [{ benchmark, sittings }])
      else already.push({ benchmark, sittings })
    }
  }
  const benchmarksIn = (sectionId: SectionId, subjectId: SubjectId) =>
    benchmarksByClassAndSubject.get(`${sectionId}|${subjectId}`) ?? []

  const taughtSubjectIds = new Set(
    [...workByClassAndSubject.values()].flat().map((a) => a.subjectId),
  )
  // A subject screened but not otherwise graded this term still belongs on the card, so
  // the benchmark section is not the one thing a card silently drops.
  const screenedSubjectIds = new Set(
    [...benchmarksByClassAndSubject.values()].flat().map((b) => b.benchmark.subjectId),
  )
  const reportable = Object.values(gb.subjects)
    .filter((s) => taughtSubjectIds.has(s.id) || screenedSubjectIds.has(s.id))
    .sort((a, b) => a.sortOrder - b.sortOrder)

  for (const subject of reportable) {
    // A subject is graded within one class; the first class that taught it wins. A
    // subject that was only screened has no work to find it by, so it falls back to the
    // class that owns it.
    const section =
      sections.find((s) => workIn(s.id, subject.id).length > 0) ??
      sections.find((s) => s.id === subject.sectionId)
    if (section === undefined) continue
    const grade = courseGrade(gb, {
      studentId,
      sectionId: section.id,
      subjectId: subject.id,
      range,
    })

    const shownBenchmarks = benchmarksIn(section.id, subject.id)
    // The standards the term's work is tagged with, and the ones a benchmark on this card
    // is tagged with: a card draws a benchmark under its standard, so that standard has a
    // line whether or not any work was marked against it. The line is all it adds. No level
    // is worked out from a benchmark, and standardRollup below never reads one.
    const taggedStandardIds = new Set([
      ...workIn(section.id, subject.id).flatMap((a) => a.standardIds),
      ...shownBenchmarks.flatMap((b) => b.benchmark.standardIds),
    ])
    // Everything above a tagged standard comes along: the work counts for those too, and
    // the card shows each with the level of everything under it.
    const shown = new Set(taggedStandardIds)
    for (const id of taggedStandardIds)
      for (const above of ancestorsOf(gb.standards, id)) shown.add(above)
    const standards = Object.values(gb.standards)
      .filter((s) => s.subjectId === subject.id && shown.has(s.id))
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((standard) => ({
        standard,
        rollup: standardRollup(gb, {
          studentId,
          standardId: standard.id,
          sectionId: section.id,
          range,
        }),
      }))

    subjects.push({ subject, grade, standards, benchmarks: shownBenchmarks })
  }

  return { studentId, reportId, subjects }
}

// The frozen form stored on a finalized report card.
export function snapshotSubject(summary: ReportCardSubjectSummary): SubjectSnapshot {
  return {
    grade:
      summary.grade.kind === 'grade'
        ? {
            // The floor only. Holding this down to full marks meant a class with extra
            // credit, or a scale with a band above 100, showed one grade in the draft and a
            // lower one the moment the card was settled -- and a settled card is the copy a
            // parent keeps.
            percent: Math.max(0, summary.grade.percent),
            earned: summary.grade.earned,
            possible: summary.grade.possible,
            ...(summary.grade.letter === undefined ? {} : { letter: summary.grade.letter }),
          }
        : null,
    standards: summary.standards.map((s) => ({
      standardId: s.standard.id,
      percent: s.rollup.kind === 'rollup' ? s.rollup.percent : null,
      evidenceCount: s.rollup.kind === 'rollup' ? s.rollup.n : 0,
      // Its name as well as its numbers, so the line survives the standard being deleted.
      // See StandardSnapshot: the card used to read the name off the live tree, so a
      // standard removed in the spring took its line off a card issued in the autumn.
      code: s.standard.code,
      label: s.standard.label,
      ...(s.rollup.kind === 'rollup' && s.rollup.level !== undefined
        ? {
            level:
              s.rollup.scale === undefined
                ? (s.rollup.level.label ?? '')
                : levelText(s.rollup.scale, s.rollup.level),
            // The color goes with the word, so a finalized card keeps the dot the draft
            // had. Frozen for the same reason the word is: the scale can be recolored
            // afterwards, and a card a parent already has should not restyle itself.
            ...(s.rollup.level.color === undefined ? {} : { color: s.rollup.level.color }),
          }
        : {}),
    })),
    benchmarks: summary.benchmarks.map((b) => ({
      name: b.benchmark.name,
      ...(b.benchmark.unit === undefined ? {} : { unit: b.benchmark.unit }),
      ...(b.benchmark.scoreFormat === undefined ? {} : { scoreFormat: b.benchmark.scoreFormat }),
      // Which standards it was drawn under, so a finalized card keeps it there after the
      // test is retagged or deleted.
      standardIds: b.benchmark.standardIds,
      sittings: b.sittings.map((x) => ({
        label: x.label,
        score: x.score ?? null,
        ...(x.band === undefined ? {} : { band: x.band.label }),
      })),
    })),
  }
}
