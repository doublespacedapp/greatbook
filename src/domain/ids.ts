import { nanoid } from 'nanoid'
import { z } from 'zod'

// Branded ids: each entity has its own string type so a StudentId cannot be
// passed where an AssignmentId is expected. Values are nanoid strings.

// The type parameter is the whole point: it names the brand on the returned schema.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
function idSchema<Brand extends string>() {
  return z.string().min(1).brand<Brand>()
}

export const SectionId = idSchema<'SectionId'>()
export const EnrollmentId = idSchema<'EnrollmentId'>()
export const TermId = idSchema<'TermId'>()
export const StudentId = idSchema<'StudentId'>()
export const SubjectId = idSchema<'SubjectId'>()
export const StandardId = idSchema<'StandardId'>()
export const FrameworkId = idSchema<'FrameworkId'>()
export const CategoryId = idSchema<'CategoryId'>()
export const ScaleId = idSchema<'ScaleId'>()
export const BenchmarkId = idSchema<'BenchmarkId'>()
export const BenchmarkWindowId = idSchema<'BenchmarkWindowId'>()
export const BehaviorId = idSchema<'BehaviorId'>()
export const AntecedentId = idSchema<'AntecedentId'>()
export const ConsequenceId = idSchema<'ConsequenceId'>()
export const BehaviorRecordId = idSchema<'BehaviorRecordId'>()
export const ContactMethodId = idSchema<'ContactMethodId'>()
export const ContactRecordId = idSchema<'ContactRecordId'>()
export const AssignmentId = idSchema<'AssignmentId'>()
export const RotationId = idSchema<'RotationId'>()
export const TimeBlockId = idSchema<'TimeBlockId'>()
export const PulloutId = idSchema<'PulloutId'>()
export const AdultId = idSchema<'AdultId'>()
export const ListId = idSchema<'ListId'>()
export const ListOptionId = idSchema<'ListOptionId'>()
export const ListCategoryId = idSchema<'ListCategoryId'>()
export const ReportId = idSchema<'ReportId'>()
export const ReportCardId = idSchema<'ReportCardId'>()
export const CommentTemplateId = idSchema<'CommentTemplateId'>()

// What names one thing a teacher describes once and keeps in more than one class: the
// same quiz in three periods of the same course.
//
// Unlike every other id here, it names no row. Nothing owns it and nothing can be looked
// up by it, and that is the point. The alternative is for each copy to point at whichever
// class was typed in first, which puts one copy in charge: deleting that class deletes the
// row the others point at, and the gradebook will not open again. A name no member holds
// cannot be broken by losing a member.
export const CopyGroupId = idSchema<'CopyGroupId'>()

// What names the gradebook itself, so that two copies of it can be told from two
// different gradebooks.
//
// Everything else here names something inside a gradebook. This names the whole, and it
// exists because copies of a gradebook are kept in more than one place and brought back
// into agreement without asking the teacher anything. Doing that safely means being
// certain the copies are the same gradebook: without a name for the whole, "this
// gradebook, changed on another computer" and "a different gradebook that happens to sit
// in this folder" are the same thing to look at, and combining those two would destroy a
// year of work.
export const DocumentId = idSchema<'DocumentId'>()

export type SectionId = z.infer<typeof SectionId>
export type EnrollmentId = z.infer<typeof EnrollmentId>
export type TermId = z.infer<typeof TermId>
export type StudentId = z.infer<typeof StudentId>
export type SubjectId = z.infer<typeof SubjectId>
export type StandardId = z.infer<typeof StandardId>
export type FrameworkId = z.infer<typeof FrameworkId>
export type CategoryId = z.infer<typeof CategoryId>
export type ScaleId = z.infer<typeof ScaleId>
export type BenchmarkId = z.infer<typeof BenchmarkId>
export type BenchmarkWindowId = z.infer<typeof BenchmarkWindowId>
export type BehaviorId = z.infer<typeof BehaviorId>
export type AntecedentId = z.infer<typeof AntecedentId>
export type ConsequenceId = z.infer<typeof ConsequenceId>
export type BehaviorRecordId = z.infer<typeof BehaviorRecordId>
export type ContactMethodId = z.infer<typeof ContactMethodId>
export type ContactRecordId = z.infer<typeof ContactRecordId>
export type AssignmentId = z.infer<typeof AssignmentId>
export type RotationId = z.infer<typeof RotationId>
export type TimeBlockId = z.infer<typeof TimeBlockId>
export type PulloutId = z.infer<typeof PulloutId>
export type AdultId = z.infer<typeof AdultId>
export type ListId = z.infer<typeof ListId>
export type ListOptionId = z.infer<typeof ListOptionId>
export type ListCategoryId = z.infer<typeof ListCategoryId>
export type ReportId = z.infer<typeof ReportId>
export type ReportCardId = z.infer<typeof ReportCardId>
export type CommentTemplateId = z.infer<typeof CommentTemplateId>
export type CopyGroupId = z.infer<typeof CopyGroupId>
export type DocumentId = z.infer<typeof DocumentId>

type IdSchema<T> = { parse: (value: unknown) => T }

function make<T>(schema: IdSchema<T>, value?: string): T {
  return schema.parse(value ?? nanoid(12))
}

export const newId = {
  section: (v?: string) => make(SectionId, v),
  enrollment: (v?: string) => make(EnrollmentId, v),
  term: (v?: string) => make(TermId, v),
  student: (v?: string) => make(StudentId, v),
  subject: (v?: string) => make(SubjectId, v),
  standard: (v?: string) => make(StandardId, v),
  framework: (v?: string) => make(FrameworkId, v),
  category: (v?: string) => make(CategoryId, v),
  scale: (v?: string) => make(ScaleId, v),
  benchmark: (v?: string) => make(BenchmarkId, v),
  benchmarkWindow: (v?: string) => make(BenchmarkWindowId, v),
  behavior: (v?: string) => make(BehaviorId, v),
  antecedent: (v?: string) => make(AntecedentId, v),
  consequence: (v?: string) => make(ConsequenceId, v),
  behaviorRecord: (v?: string) => make(BehaviorRecordId, v),
  contactMethod: (v?: string) => make(ContactMethodId, v),
  contactRecord: (v?: string) => make(ContactRecordId, v),
  assignment: (v?: string) => make(AssignmentId, v),
  rotation: (v?: string) => make(RotationId, v),
  timeBlock: (v?: string) => make(TimeBlockId, v),
  pullout: (v?: string) => make(PulloutId, v),
  adult: (v?: string) => make(AdultId, v),
  list: (v?: string) => make(ListId, v),
  listOption: (v?: string) => make(ListOptionId, v),
  listCategory: (v?: string) => make(ListCategoryId, v),
  report: (v?: string) => make(ReportId, v),
  reportCard: (v?: string) => make(ReportCardId, v),
  commentTemplate: (v?: string) => make(CommentTemplateId, v),
  copyGroup: (v?: string) => make(CopyGroupId, v),
  // Random, because two teachers starting a gradebook on the same day of the same year
  // must not end up with the same name for two unrelated years of work.
  document: (v?: string) => make(DocumentId, v),
}

// Score rows are keyed by student and assignment rather than by their own id.
export const ScoreKey = z
  .string()
  .regex(/^[^:]+:[^:]+$/)
  .brand<'ScoreKey'>()
export type ScoreKey = z.infer<typeof ScoreKey>

export function scoreKey(studentId: StudentId, assignmentId: AssignmentId): ScoreKey {
  return ScoreKey.parse(`${studentId}:${assignmentId}`)
}

// Benchmark results are keyed by student and window, since a window is one sitting of a
// test and a student has one score per sitting. A separate brand from ScoreKey so a
// benchmark result cannot be looked up in the scores it never joins.
export const BenchmarkResultKey = z
  .string()
  .regex(/^[^:]+:[^:]+$/)
  .brand<'BenchmarkResultKey'>()
export type BenchmarkResultKey = z.infer<typeof BenchmarkResultKey>

export function benchmarkResultKey(
  studentId: StudentId,
  windowId: BenchmarkWindowId,
): BenchmarkResultKey {
  return BenchmarkResultKey.parse(`${studentId}:${windowId}`)
}

// What a class does on one date instead of its usual week, keyed by the class and the day
// rather than by an id of its own.
//
// The third compound key, and it is here for the reason the first two are: the pair is
// what identifies the thing. A class has one Tuesday the 14th, so two computers that both
// wrote something about it have to come back to one row. Given nanoids they would come
// back to two, and a teacher would be shown two Tuesdays with no way to tell which one
// the screen is reading -- the same trap a mark keyed by its own id would fall into.
//
// A separate brand from the two above so a day cannot be looked up among the marks.
export const DayPlanKey = z
  .string()
  .regex(/^[^:]+:\d{4}-\d{2}-\d{2}$/)
  .brand<'DayPlanKey'>()
export type DayPlanKey = z.infer<typeof DayPlanKey>

export function dayPlanKey(sectionId: SectionId, date: string): DayPlanKey {
  return DayPlanKey.parse(`${sectionId}:${date}`)
}

// What one child is owed of one service, keyed by the pair rather than by an id of its own.
//
// The fourth compound key, for the reason the other three have one: the pair is what
// identifies the thing. A child is owed one figure of speech minutes a week, so two
// computers that both wrote it down have to come back to one row -- given ids of their own
// they would come back to two, and the screen would read one of them and quietly ignore the
// other. It also means nothing has to scan for a child's row: the key is known from the two
// ids the caller already holds.
//
// Its own brand, so a requirement cannot be looked up among the marks.
export const ServiceMinutesKey = z
  .string()
  .regex(/^[^:]+:[^:]+$/)
  .brand<'ServiceMinutesKey'>()
export type ServiceMinutesKey = z.infer<typeof ServiceMinutesKey>

export function serviceMinutesKey(pulloutId: PulloutId, studentId: StudentId): ServiceMinutesKey {
  return ServiceMinutesKey.parse(`${pulloutId}:${studentId}`)
}

// One student's answer to one of a class's own columns, keyed by the pair rather than by an
// id of its own.
//
// The fifth compound key, and the reason is the one the other four give: the pair is what
// identifies the thing. A student has one answer per column, so two computers that both
// wrote one have to come back to a single row. Given ids of their own they would come back
// to two, and a teacher would be shown two answers with no way to tell which the screen is
// reading.
//
// The column first and the student second, which splits the precedents above: a mark and a
// screener result name the child first, and a service requirement names the service. This
// follows the service, because it is the same shape of row -- a per-student value hanging
// off a row the teacher made -- and because the tab reads a column at a time. The grouped
// view is one column, so a key that sorts by column sorts the way the rows are used.
//
// Its own brand, so an answer cannot be looked up among the marks.
export const ListEntryKey = z
  .string()
  .regex(/^[^:]+:[^:]+$/)
  .brand<'ListEntryKey'>()
export type ListEntryKey = z.infer<typeof ListEntryKey>

export function listEntryKey(listId: ListId, studentId: StudentId): ListEntryKey {
  return ListEntryKey.parse(`${listId}:${studentId}`)
}

// What the class is doing in one block on one date, keyed by the block and the day rather
// than by an id of its own.
//
// The sixth compound key, and the reason is the one the other five give: the pair is what
// identifies the thing. A class has one Tuesday Math, so two computers that both wrote a
// plan for it have to come back to one row. Given ids of their own they would come back to
// two, and a teacher would be shown two plans for one lesson with no way to tell which the
// screen is reading.
//
// The block first and the date second, following the day plan above, which names the class
// and then the day: the wider thing first, so that a key sorts into the runs it is read in.
// A block's plans across the year are what "move this lesson and the rest with it" walks.
//
// Not keyed by the class and the date, which is what a day plan is: a class has several
// blocks on a Tuesday and each is planned separately, so that key would hold one plan where
// five are needed. The block already names its class, so nothing is lost.
//
// Its own brand, so a plan cannot be looked up among the days.
export const LessonKey = z
  .string()
  .regex(/^[^:]+:\d{4}-\d{2}-\d{2}$/)
  .brand<'LessonKey'>()
export type LessonKey = z.infer<typeof LessonKey>

export function lessonKey(timeBlockId: TimeBlockId, date: string): LessonKey {
  return LessonKey.parse(`${timeBlockId}:${date}`)
}
