import { z } from 'zod'

import { grading } from '@/copy'

import { CalendarDate, Instant } from '../dates'
import {
  CommentTemplateId,
  ReportCardId,
  ReportId,
  SectionId,
  StandardId,
  StudentId,
  SubjectId,
} from '../ids'
import { NonEmptyString, SortOrder, Fraction } from './common'

// Snapshot of a computed course grade, stored on a finalized report card.
export const GradeSnapshot = z.object({
  percent: Fraction,
  letter: z.string().optional(),
  earned: z.number(),
  possible: z.number(),
})
export type GradeSnapshot = z.infer<typeof GradeSnapshot>

export const StandardSnapshot = z.object({
  standardId: StandardId,
  percent: Fraction.nullable(),
  level: z.string().optional(),
  // The level's color as it was when the card was finalized, so a frozen card keeps the
  // dot the draft had rather than losing it the moment it is settled.
  //
  // Stored rather than looked up, for the reason the label is stored: a finalized card has
  // to keep saying the same thing after the scale is recolored, renamed, or deleted. A
  // lookup by label would quietly restyle a card a parent already has.
  //
  // Optional, so a card finalized before this existed still reads -- it simply has no dot.
  color: z.string().optional(),
  evidenceCount: z.number().int().min(0),
  // What the standard was called on the day the card was finalized.
  //
  // The row itself was read from the live standards tree and only its numbers came from
  // here, so a standard deleted afterwards took its whole line off a card a parent already
  // had -- silently, with the rest of the card unchanged. These two are what let the line
  // stand on its own, which is the same reason a benchmark snapshot below keeps names
  // rather than ids.
  //
  // Both optional, so a card finalized before this existed still reads. A line whose name
  // was never recorded cannot be printed at all, so those cards keep the old behavior
  // rather than growing a nameless row.
  code: z.string().optional(),
  label: z.string().optional(),
})
export type StandardSnapshot = z.infer<typeof StandardSnapshot>

// A benchmark as it read on the day the card was finalized.
//
// Names and band labels rather than ids, unlike a standard snapshot, because a finalized
// card has to keep saying the same thing after the test is renamed, its ranges are
// corrected, or it is deleted altogether. Nothing here is a grade: a card shows these
// beside the subject, and no course grade or standard level is worked out from them.
export const BenchmarkSittingSnapshot = z.object({
  label: NonEmptyString,
  // null when the student was not assessed in that window.
  score: z.number().nullable(),
  band: z.string().optional(),
})
export type BenchmarkSittingSnapshot = z.infer<typeof BenchmarkSittingSnapshot>

export const BenchmarkSnapshot = z.object({
  name: NonEmptyString,
  unit: NonEmptyString.optional(),
  // How the scores below were written on the day, so a card finalized with "7:42" on it
  // does not turn into 462 when the test is deleted. Absent is a plain number, which is
  // every card finalized before a benchmark could be a time.
  scoreFormat: z.literal('time').optional(),
  // The standards the test was tagged with on the day the card was finalized, which is
  // where on the card it was drawn: under each of them, or in the block of its own when it
  // had none. Ids here, unlike the name above, because they point at lines of this same
  // snapshot (StandardSnapshot.standardId) rather than at the live tree.
  //
  // Optional, so a card finalized before this existed still reads, with its benchmarks in
  // the block they were printed in.
  standardIds: z.array(StandardId).optional(),
  sittings: z.array(BenchmarkSittingSnapshot),
})
export type BenchmarkSnapshot = z.infer<typeof BenchmarkSnapshot>

export const SubjectSnapshot = z.object({
  grade: GradeSnapshot.nullable(),
  standards: z.array(StandardSnapshot),
  // Optional so a card finalized before benchmarks existed still reads.
  benchmarks: z.array(BenchmarkSnapshot).optional(),
})
export type SubjectSnapshot = z.infer<typeof SubjectSnapshot>

export const ReportCardSubject = z.object({
  subjectId: SubjectId,
  // Present once finalized; a draft recomputes live.
  computed: SubjectSnapshot.optional(),
  // The teacher's grade for the card: a letter, a level, free text, or "Incomplete".
  assignedGrade: z.string().optional(),
  comment: z.string().optional(),
})
export type ReportCardSubject = z.infer<typeof ReportCardSubject>

// What a report puts on its cards.
//
// Per report rather than per class, because that is the difference between the documents a
// teacher issues: a quarterly card carries grades, and the summary written for a conference
// is mostly what happened and who was called. Choosing once for the class would make one of
// those two wrong.
//
// Grades on and the rest off is what a card has always shown, so an existing report keeps
// looking like itself. Benchmarks stay tied to the class's own switch as well: a class that
// gives no screeners has none to put on a card whatever a report asks for.
export const ReportIncludes = z.object({
  // The course grade per subject.
  grades: z.boolean().default(true),
  // What goes under that grade. Two switches rather than a three-way choice between
  // standards, categories and neither: they are not alternatives -- a card can show both,
  // and "neither" is not a thing to choose but what is left when both are off.
  //
  // Defaulted so a report stored before these existed reads as what it was: standards
  // under each subject, which is all a card could ever show.
  //
  // Categories needs no new arithmetic. A course grade is worked out category by category
  // already, and byCategory has been on it all along with nothing reading it.
  standards: z.boolean().default(true),
  categories: z.boolean().default(false),
  benchmarks: z.boolean().default(true),
  // Neither has ever been on a card. Both are a record of the child rather than a
  // measurement of them, which is why they are off unless a teacher asks: see behavior.ts
  // on why a behavior enters no grade.
  behaviors: z.boolean().default(false),
  contacts: z.boolean().default(false),
})
export type ReportIncludes = z.infer<typeof ReportIncludes>

// A report a teacher issues: what it is called, and the stretch of the calendar it covers.
//
// Its own entity rather than a grading period, and the two are deliberately not the same
// thing. A grading period decides which period a piece of work counts toward, so periods
// may not overlap and a class has one run of them. A report is a document a teacher chooses
// to produce, so there can be as many as they like and they are free to overlap: a progress
// report for the first two weeks of November sits inside Quarter 2, and both are real.
//
// Set up once and filled in per student, the way a grading period was. A teacher naming a
// range for every child in turn would be doing the same work thirty times.
//
// Per class, because its cards are: a card's subjects all come from one class, which is
// checked on the gradebook.
export const Report = z
  .object({
    id: ReportId,
    sectionId: SectionId,
    // "Quarter 1", "Progress report", "Conference summary". A teacher's own word for the
    // document, which is why it is not derived from the dates.
    name: NonEmptyString,
    startDate: CalendarDate,
    endDate: CalendarDate,
    includes: ReportIncludes,
    sortOrder: SortOrder,
  })
  .refine((report) => report.startDate <= report.endDate, {
    message: grading.reportBackwards,
    path: ['endDate'],
  })
export type Report = z.infer<typeof Report>

export const ReportCard = z.object({
  id: ReportCardId,
  studentId: StudentId,
  // Which report this is a card for. It was a grading period, which capped a teacher at
  // one card per period; a report is a thing they can make as many of as they need.
  reportId: ReportId,
  subjects: z.array(ReportCardSubject),
  overallComment: z.string().optional(),
  finalizedAt: Instant.optional(),
  updatedAt: Instant,
})
export type ReportCard = z.infer<typeof ReportCard>

export const CommentTemplate = z.object({
  id: CommentTemplateId,
  text: NonEmptyString,
  tags: z.array(NonEmptyString),
})
export type CommentTemplate = z.infer<typeof CommentTemplate>
