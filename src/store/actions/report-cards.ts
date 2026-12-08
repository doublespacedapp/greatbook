import type { Instant } from '@/domain/dates'
import { nextSortOrderIn } from '@/domain/order'
import {
  type CommentTemplateId,
  type ReportCardId,
  type StudentId,
  type SubjectId,
  type ReportId,
  newId,
} from '@/domain/ids'
import type { CommentTemplate, Report, ReportCard, SubjectSnapshot } from '@/domain/schema'
import { type Draft, touch } from './shared'

// Reports, the cards a teacher fills in on them, and the comments they reuse.

// A report a class issues: a name and a stretch of the calendar.
//
// As many as a teacher wants, and they may overlap, which is the whole difference between
// a report and a grading period. A progress report covering the first two weeks of
// November sits inside Quarter 2, and neither is wrong.
export function upsertReport(
  gb: Draft,
  report: Omit<Report, 'id' | 'sortOrder'> & { id?: ReportId },
  at: Instant,
): ReportId {
  const id = report.id ?? newId.report()
  const existing = gb.reports[id]
  gb.reports[id] = {
    ...report,
    id,
    sortOrder: existing?.sortOrder ?? nextSortOrderIn(gb.reports, report.sectionId),
  }
  touch(gb, at)
  return id
}

// A report and every card written on it.
//
// The cards go with it, unlike the work in a grading period, and the difference is what
// each thing is. A grading period is a stretch of the calendar that work falls into on its
// own; a card exists only as part of a report, so a card whose report is gone is a document
// about nothing. The teacher is told how many are about to go: see reportCardCount.
export function removeReport(gb: Draft, reportId: ReportId, at: Instant): void {
  for (const [id, rc] of Object.entries(gb.reportCards))
    if (rc.reportId === reportId) delete gb.reportCards[id]
  delete gb.reports[reportId]
  touch(gb, at)
}

// How many cards have been written on a report, for the warning before it is deleted.
export function reportCardCount(gb: Draft, reportId: ReportId): number {
  return Object.values(gb.reportCards).filter((rc) => rc.reportId === reportId).length
}

function findReportCard(
  gb: Draft,
  studentId: StudentId,
  reportId: ReportId,
): ReportCard | undefined {
  return Object.values(gb.reportCards).find(
    (rc) => rc.studentId === studentId && rc.reportId === reportId,
  )
}

export function setReportCardSubject(
  gb: Draft,
  studentId: StudentId,
  reportId: ReportId,
  subjectId: SubjectId,
  patch: { assignedGrade?: string | undefined; comment?: string | undefined },
  at: Instant,
): ReportCardId {
  let card = findReportCard(gb, studentId, reportId)
  if (card === undefined) {
    card = { id: newId.reportCard(), studentId, reportId, subjects: [], updatedAt: at }
    gb.reportCards[card.id] = card
  }
  if (card.finalizedAt !== undefined) return card.id
  let entry = card.subjects.find((s) => s.subjectId === subjectId)
  if (entry === undefined) {
    entry = { subjectId }
    card.subjects.push(entry)
  }
  if ('assignedGrade' in patch) {
    if (patch.assignedGrade === undefined || patch.assignedGrade.trim() === '')
      delete entry.assignedGrade
    else entry.assignedGrade = patch.assignedGrade
  }
  if ('comment' in patch) {
    if (patch.comment === undefined || patch.comment.trim() === '') delete entry.comment
    else entry.comment = patch.comment
  }
  card.updatedAt = at
  touch(gb, at)
  return card.id
}

// Freezes the computed numbers alongside the teacher's grades and comments.
export function finalizeReportCard(
  gb: Draft,
  studentId: StudentId,
  reportId: ReportId,
  snapshots: { subjectId: SubjectId; computed: SubjectSnapshot }[],
  at: Instant,
): void {
  let card = findReportCard(gb, studentId, reportId)
  if (card === undefined) {
    card = { id: newId.reportCard(), studentId, reportId, subjects: [], updatedAt: at }
    gb.reportCards[card.id] = card
  }
  for (const snap of snapshots) {
    let entry = card.subjects.find((s) => s.subjectId === snap.subjectId)
    if (entry === undefined) {
      entry = { subjectId: snap.subjectId }
      card.subjects.push(entry)
    }
    entry.computed = snap.computed
  }
  card.finalizedAt = at
  card.updatedAt = at
  touch(gb, at)
}

export function reopenReportCard(
  gb: Draft,
  studentId: StudentId,
  reportId: ReportId,
  at: Instant,
): void {
  const card = findReportCard(gb, studentId, reportId)
  if (card === undefined) return
  delete card.finalizedAt
  for (const entry of card.subjects) delete entry.computed
  card.updatedAt = at
  touch(gb, at)
}

export function upsertCommentTemplate(
  gb: Draft,
  template: Omit<CommentTemplate, 'id'> & { id?: CommentTemplateId },
  at: Instant,
): CommentTemplateId {
  const id = template.id ?? newId.commentTemplate()
  gb.commentTemplates[id] = { ...template, id }
  touch(gb, at)
  return id
}

export function removeCommentTemplate(gb: Draft, id: CommentTemplateId, at: Instant): void {
  delete gb.commentTemplates[id]
  touch(gb, at)
}
