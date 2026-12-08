import { z } from 'zod'

import { grading } from '@/copy'

import { CalendarDate, Instant } from '../dates'
import { ScaleId, SectionId, TermId } from '../ids'
import { GradeLevel, NonEmptyString, SortOrder } from './common'
import { TabBar } from './tabs'

export const GradeMode = z.discriminatedUnion('kind', [
  // Earned points over possible points across every counted assignment.
  z.object({ kind: z.literal('totalPoints') }),
  // Each category is graded on its own, then combined by category weight.
  z.object({ kind: z.literal('weightedCategories') }),
])
export type GradeMode = z.infer<typeof GradeMode>

// How a missing paper counts, in the course grade and in a standard level alike.
//
// One question, not two. The course grade used to have its own three-option answer --
// including a minimum percent -- beside a two-option one for levels, and nobody holds two
// opinions about whether a paper that never arrived counts. Either it counts as nothing
// earned or it counts for nothing at all.
export const MissingTreatment = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('zero') }),
  z.object({ kind: z.literal('exclude') }),
])
export type MissingTreatment = z.infer<typeof MissingTreatment>

// What a late paper is docked, in points or in percent.
//
// A deduction rather than a replacement, because the score a teacher typed is a fact about
// the work and the penalty is a fact about when it arrived. Keeping them apart is what lets
// a cell show what the work now counts for while the hover still shows what it earned; a
// teacher who does their own arithmetic and types the reduced number loses the second one
// for good.
//
// Points and percent both, because a class marked out of 20 and a class marked out of 100
// do not mean the same thing by "minus five". Percent is of what the assignment is worth,
// so minus ten percent takes two points off a paper out of twenty.
export const LatePenalty = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('none') }),
  z.object({ kind: z.literal('points'), amount: z.number().gt(0) }),
  z.object({ kind: z.literal('percent'), amount: z.number().gt(0).max(100) }),
])
export type LatePenalty = z.infer<typeof LatePenalty>

// How many decimals a percent shows. Nothing about which way a half goes: it always goes
// up. See roundedPercent for why that stopped being a choice.
export const Rounding = z.object({
  decimals: z.union([z.literal(0), z.literal(1), z.literal(2)]),
})
export type Rounding = z.infer<typeof Rounding>

export const GradingPolicy = z.object({
  // Standards mode: no percents or letters anywhere; every summary is a level on a
  // standard. Off: percents and letters per assignment and subject.
  standardsMode: z.boolean().default(false),
  // Which tabs the class has is not here. It used to be: five booleans sat under this
  // one, each carrying its own note saying nothing about grading changed either way,
  // which is as close as a field can come to saying it is in the wrong object. They are
  // now the class's tab bar, on the Section beside this. See schema/tabs.ts.
  mode: GradeMode,
  letterScaleId: ScaleId.optional(),
  masteryScaleId: ScaleId.optional(),
  missingTreatment: MissingTreatment,
  // Defaulted rather than required: a gradebook written before there was such a thing as a
  // late penalty docks nothing, which is what it has been doing all along.
  latePenalty: LatePenalty.default({ kind: 'none' }),
  rounding: Rounding,
})
export type GradingPolicy = z.infer<typeof GradingPolicy>

// A class. Everything it teaches with belongs to it: its subjects, standards,
// categories, scales, and grading settings, so two classes can be organized and
// graded completely differently.
export const Section = z.object({
  id: SectionId,
  name: NonEmptyString,
  // Optional: a class need not be for one grade. Missing means the teacher has not said,
  // which is not the same as 'other', a level the teacher chose.
  gradeLevel: GradeLevel.optional(),
  gradingPolicy: GradingPolicy,
  // Which tabs this class has and the order its bar draws them in.
  //
  // Required rather than defaulted, unlike most fields added after the fact. A default
  // would let a template file, or a migration written in a hurry, quietly produce a bar
  // nobody chose; required means every place that builds a class is a compile error until
  // it says what its bar is.
  tabs: TabBar,
  sortOrder: SortOrder,
  createdAt: Instant,
})
export type Section = z.infer<typeof Section>

// A grading period, belonging to one class.
//
// Per class rather than per gradebook, which is what it used to be. A teacher does not
// always run one calendar: a year-long class is marked in four quarters while the semester
// course beside it has two, and a shared set makes one of those two wrong. The cost is
// that a teacher whose classes do share a calendar sets the same dates up more than once,
// which is why duplicating a class carries its periods with it.
export const Term = z
  .object({
    id: TermId,
    sectionId: SectionId,
    name: NonEmptyString,
    startDate: CalendarDate,
    endDate: CalendarDate,
    sortOrder: SortOrder,
  })
  .refine((term) => term.startDate <= term.endDate, {
    message: grading.termBackwards,
    path: ['endDate'],
  })
export type Term = z.infer<typeof Term>
