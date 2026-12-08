import { z } from 'zod'

import { grading } from '@/copy'

import { Instant } from '../dates'
import { CategoryId, FrameworkId, ScaleId, SectionId, StandardId, SubjectId } from '../ids'
import { GradeLevel, HexColor, NonEmptyString, SortOrder, Symbol, Fraction } from './common'

export const Subject = z.object({
  id: SubjectId,
  sectionId: SectionId,
  name: NonEmptyString,
  color: HexColor,
  symbol: Symbol.optional(),
  sortOrder: SortOrder,
})
export type Subject = z.infer<typeof Subject>

// An imported set of standards, such as Common Core Math. Standards remember which
// framework they came from so a later import updates rather than duplicates.
export const Framework = z.object({
  id: FrameworkId,
  name: NonEmptyString,
  publisher: NonEmptyString.optional(),
  version: NonEmptyString.optional(),
  importedAt: Instant,
})
export type Framework = z.infer<typeof Framework>

export const StandardSource = z.object({
  frameworkId: FrameworkId,
  externalId: NonEmptyString,
})

// A standard is something an assignment can be tagged with and a student gets a
// level on. Standards nest, and there is one kind: a domain, a cluster and the standard
// under them are all standards. Before version 24 a row could instead be a "group", which
// organized standards and had no level; those rows are read as standards now, and the
// `kind` they carried is dropped on the way in.
export const Standard = z.object({
  id: StandardId,
  sectionId: SectionId,
  // What a framework calls it, such as 4.NBT.B.5. Optional: a standard a teacher writes
  // in needs only its name, and wherever a code would be shown alone the name is shown.
  code: NonEmptyString.optional(),
  label: NonEmptyString,
  description: z.string().optional(),
  subjectId: SubjectId,
  // The standard this sits under. Work tagged with a standard counts for everything above
  // it: see standardRollup.
  parentStandardId: StandardId.optional(),
  gradeLevels: z.array(GradeLevel).optional(),
  source: StandardSource.optional(),
  // Fall back to the subject's color and symbol when absent.
  color: HexColor.optional(),
  symbol: Symbol.optional(),
  sortOrder: SortOrder,
})
export type Standard = z.infer<typeof Standard>

// Assignment type such as Homework or Test. Weight applies in weighted-categories
// mode. dropLowestN removes that many lowest scores in the category before grading.
export const Category = z.object({
  id: CategoryId,
  sectionId: SectionId,
  name: NonEmptyString,
  color: HexColor.optional(),
  weight: z.number().min(0).optional(),
  dropLowestN: z.number().int().min(0).optional(),
  // False where work filed here is left out of the grade and of the standards levels,
  // however the class grades. Missing means it counts, which is what every category did
  // before this field existed.
  //
  // Its own answer rather than a weight of zero, because the two questions are different.
  // Whether a category counts is asked of every class; how much it counts is asked only of
  // a class that weights its categories. Teachers file work under categories to find it
  // again as well as to grade it, and "Practice" in a class graded on total points had no
  // way to say it was only for finding.
  countsTowardGrade: z.boolean().optional(),
  sortOrder: SortOrder,
})
export type Category = z.infer<typeof Category>

// A level's number is its position in the scale, so 1 is the lowest. The label is
// the name a teacher gives it and is optional: a scale can be plain 1, 2, 3, 4.
// Letter scales are the other way round, where the label is the whole point.
export const ScaleLevel = z.object({
  label: NonEmptyString.optional(),
  minPercent: Fraction,
  color: HexColor.optional(),
})
export type ScaleLevel = z.infer<typeof ScaleLevel>

// A letter scale (A, A-, B+ ...) or a mastery scale (Beginning ... Advanced).
// Levels are ascending by minPercent; the highest level whose minimum is at or below
// the rounded percent is the match.
export const Scale = z
  .object({
    id: ScaleId,
    sectionId: SectionId,
    kind: z.enum(['letter', 'mastery']),
    name: NonEmptyString,
    levels: z.array(ScaleLevel).min(1),
  })
  .superRefine((scale, ctx) => {
    if (scale.kind === 'letter') {
      scale.levels.forEach((level, i) => {
        if (level.label === undefined)
          ctx.addIssue({
            code: 'custom',
            message: grading.scale.letterNeedsLabel,
            path: ['levels', i, 'label'],
          })
      })
    }
    for (let i = 1; i < scale.levels.length; i += 1) {
      const prev = scale.levels[i - 1]
      const cur = scale.levels[i]
      if (prev !== undefined && cur !== undefined && cur.minPercent <= prev.minPercent) {
        ctx.addIssue({
          code: 'custom',
          message: grading.scale.levelsAscending,
          path: ['levels', i, 'minPercent'],
        })
      }
    }
  })
export type Scale = z.infer<typeof Scale>
