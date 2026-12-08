import { z } from 'zod'

import { grading } from '@/copy'

import { CalendarDate, Instant } from '../dates'
import {
  BenchmarkId,
  BenchmarkResultKey,
  BenchmarkWindowId,
  CopyGroupId,
  SectionId,
  StandardId,
  StudentId,
  SubjectId,
} from '../ids'
import { HexColor, NonEmptyString, SortOrder } from './common'

// A benchmark is a screener or periodic assessment: DIBELS, a fluency check, a math
// screener. It is deliberately not an assignment. A benchmark never enters a course
// grade, a standard level, or a report card, and keeping it in its own entity is what
// makes that true by construction rather than by remembering to filter benchmarks out at
// every place a grade is worked out.
//
// The test is set up once and given several times. That split is the whole shape here: a
// Benchmark is the test, a BenchmarkWindow is one sitting of it, and a result belongs to
// a window. A teacher sets up DIBELS in September and then adds a window each time they
// give it, rather than describing the same test three times.
//
// What a screener measures is a raw number in the units the publisher uses, such as words
// correct per minute, and the number means nothing on its own. What a teacher acts on is
// the band it falls in, and the bands are ranges of the raw score rather than
// percentages of anything. That is why none of this uses the letter and level scales the
// rest of the app grades with.

// One band, such as "At benchmark" from 70 words a minute up.
export const BenchmarkBand = z.object({
  // Required, unlike a level's label: the band name is the entire result a teacher reads.
  label: NonEmptyString,
  // The lowest raw score in this band. Bands ascend, and each runs up to the next one.
  minScore: z.number(),
  color: HexColor.optional(),
})
export type BenchmarkBand = z.infer<typeof BenchmarkBand>

// Ranges only mean anything in order, so every list of them is checked the same way,
// whether it is a test's own bands or a window's replacement for them.
function checkAscending(bands: BenchmarkBand[], ctx: z.RefinementCtx): void {
  for (let i = 1; i < bands.length; i += 1) {
    const prev = bands[i - 1]
    const cur = bands[i]
    if (prev !== undefined && cur !== undefined && cur.minScore <= prev.minScore) {
      ctx.addIssue({
        code: 'custom',
        message: grading.scale.rangesAscending,
        path: ['bands', i, 'minScore'],
      })
    }
  }
}

export const BenchmarkBands = z.array(BenchmarkBand).min(1).superRefine(checkAscending)

// The test itself, set up once.
export const Benchmark = z.object({
  id: BenchmarkId,
  sectionId: SectionId,
  subjectId: SubjectId,
  name: NonEmptyString,
  description: z.string().optional(),
  // Shown beside the number so a teacher can see what they are typing in: "wcpm",
  // "words", "points". Absent when the measure needs no unit said out loud.
  unit: NonEmptyString.optional(),
  // The top of the range, used to scale a trend line and to refuse an impossible score.
  // Absent when the measure has no ceiling, which is the ordinary case for a fluency count.
  max: z.number().gt(0).optional(),
  // How the score is written. Absent is a plain number. 'time' is a time held as whole
  // seconds and typed and shown as minutes and seconds, "7:42": the number in the document
  // is the same kind of number either way, so nothing about a result changes with this.
  scoreFormat: z.literal('time').optional(),
  // Which way is good. Absent means a higher score is better, which is every screener that
  // counts something; true is a measure where less is better, such as a time.
  //
  // The ranges are stored lowest score first either way, so this decides only which end of
  // the list is the best one: the last when absent, the first when true.
  lowerIsBetter: z.boolean().optional(),
  // The ranges this test usually uses. A window may replace them.
  bands: BenchmarkBands,
  // Every standard must belong to subjectId; enforced on the gradebook.
  standardIds: z.array(StandardId),
  // Set when the same test is kept in more than one class, and shared by every copy of
  // it. See CopyGroupId.
  copyGroupId: CopyGroupId.optional(),
  sortOrder: SortOrder,
  createdAt: Instant,
})
export type Benchmark = z.infer<typeof Benchmark>

// One sitting of one test: the autumn DIBELS, the spring DIBELS.
//
// Dated rather than put in a grading period, because a benchmark is read against the whole
// year and an autumn screener still matters in the spring.
//
// bands is the interesting field. Absent means the test's own ranges apply, which is
// what a locally made rubric wants. Present replaces them for this sitting alone, which is
// what a published screener needs: the same grade is asked for more words a minute in the
// spring than in the autumn, so one band table for the year would score most of the year
// wrongly.
export const BenchmarkWindow = z.object({
  id: BenchmarkWindowId,
  benchmarkId: BenchmarkId,
  // What the teacher calls this sitting: "Autumn", "Winter", "Week 20".
  label: NonEmptyString,
  givenDate: CalendarDate,
  bands: BenchmarkBands.optional(),
  // Set when the class took this sitting alongside other classes taking their own, and
  // shared by every copy of it. Its own group rather than its test's: three periods share
  // a test, and each September and each January is a sitting of it in all three.
  copyGroupId: CopyGroupId.optional(),
  sortOrder: SortOrder,
})
export type BenchmarkWindow = z.infer<typeof BenchmarkWindow>

// One student's raw score in one window.
//
// There is no missing and no excused here, unlike a Score. Those exist so that work a
// student did not hand in can be made to count as a zero or left out of a grade, and a
// benchmark enters no grade. A student who was not assessed simply has no row, and the
// cell is empty.
export const BenchmarkResult = z.object({
  key: BenchmarkResultKey,
  studentId: StudentId,
  windowId: BenchmarkWindowId,
  score: z.number(),
  note: z.string().optional(),
  updatedAt: Instant,
})
export type BenchmarkResult = z.infer<typeof BenchmarkResult>
