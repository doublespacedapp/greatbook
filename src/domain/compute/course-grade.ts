import { grading } from '@/copy'

import type { CalendarDate } from '../dates'
import { type DateRange, everyDate } from '../dates'
import type { AssignmentId, CategoryId, SectionId, StudentId, SubjectId } from '../ids'
import { assignmentInRange, assignmentsForSection, enrollmentFor, scoreFor } from '../query'
import type { Assignment, Category, Gradebook } from '../schema'
import { type Normalized, categoryCounts, normalizeScore } from './normalize'
import { matchLevel, roundedPercent } from './rounding'

// One piece of work behind a category's number, for a card that can be opened on it.
//
// The same shape standard-rollup's Contribution has, minus the running value: a category is
// a total rather than a run of levels, so there is no line to trace through it. What it adds
// is whether this piece was one of the dropped ones.
export type CategoryContribution = {
  assignmentId: AssignmentId
  title: string
  dueDate: CalendarDate
  percent: number
  dropped: boolean
}

export type CategoryGrade = {
  categoryId: CategoryId
  name: string
  earned: number
  possible: number
  percent: number
  weight: number
  // How many were dropped, and which they were.
  dropped: number
  contributing: CategoryContribution[]
}

export type CourseGrade =
  | { kind: 'noEvidence' }
  | {
      kind: 'grade'
      percent: number
      roundedPercent: number
      letter: string | undefined
      earned: number
      possible: number
      extraCreditEarned: number
      byCategory: CategoryGrade[]
      contributing: number
    }

export type CourseGradeInput = {
  studentId: StudentId
  sectionId: SectionId
  subjectId?: SubjectId | undefined
  range?: DateRange | undefined
}

type Item = {
  assignment: Assignment
  normalized: Extract<Normalized, { kind: 'percent' }>
}

// The course grade for one student in one section, optionally narrowed to a subject
// and a term. Total points: earned over possible across counted, non-extra-credit
// work, then extra credit earned is added to the numerator only. Weighted
// categories: each category graded on its own, drop-lowest applied, then combined by
// weight; weights are renormalized over categories that have any counted work so an
// empty category never caps the grade. A category with no weight counts as the average of
// the ones that have one: see unweightedShare.
export function courseGrade(gb: Gradebook, input: CourseGradeInput): CourseGrade {
  const section = gb.sections[input.sectionId]
  if (section === undefined) return { kind: 'noEvidence' }
  const policy = section.gradingPolicy
  const enrollment = enrollmentFor(gb, input.studentId, input.sectionId)

  const items: Item[] = []
  for (const assignment of assignmentsForSection(gb, input.sectionId)) {
    if (!assignmentInRange(assignment, input.range ?? everyDate)) continue
    if (input.subjectId !== undefined && assignment.subjectId !== input.subjectId) continue
    const normalized = normalizeScore(scoreFor(gb, input.studentId, assignment.id), assignment, {
      policy,
      enrollmentStart: enrollment?.startDate,
      scales: gb.scales,
      categories: gb.categories,
    })
    if (normalized.kind === 'percent') items.push({ assignment, normalized })
  }

  const byCategory = gradeCategories(gb, items, input.sectionId)
  const regular = byCategory.filter((c) => c.possible > 0)
  if (regular.length === 0) return { kind: 'noEvidence' }

  const extraCreditEarned = items
    .filter((i) => i.normalized.extraCredit)
    .reduce((sum, i) => sum + i.normalized.earned, 0)

  let percent: number
  let earned = 0
  let possible = 0
  for (const c of regular) {
    earned += c.earned
    possible += c.possible
  }

  // Category totals already include extra credit in their earned points.
  switch (policy.mode.kind) {
    case 'totalPoints':
      percent = possible > 0 ? earned / possible : 0
      break
    case 'weightedCategories': {
      const totalWeight = regular.reduce((sum, c) => sum + c.weight, 0)
      percent =
        totalWeight > 0
          ? regular.reduce((sum, c) => sum + c.percent * (c.weight / totalWeight), 0)
          : earned / possible
      break
    }
    default: {
      const never: never = policy.mode
      throw new Error(`Unhandled grade mode ${String(never)}`)
    }
  }

  const letterScale =
    policy.letterScaleId === undefined ? undefined : gb.scales[policy.letterScaleId]
  return {
    kind: 'grade',
    percent,
    roundedPercent: roundedPercent(percent, policy.rounding),
    letter:
      letterScale === undefined
        ? undefined
        : matchLevel(letterScale, percent, policy.rounding)?.label,
    earned,
    possible,
    extraCreditEarned,
    byCategory,
    contributing: items.length,
  }
}

// What a category with no weight counts as, beside the ones that have one: the average of
// the weights that are set, or 1 where none is.
//
// A category does not need a weight to be useful. Teachers file work under categories to
// find it again as well as to grade it, and one added from the assignment panel arrives
// with no weight at all. It used to count as 1, which is an equal share in a class where
// nothing is weighted and next to nothing beside categories weighted 20, 30 and 50 -- work
// that looked counted and moved the grade by a hundredth. As the average of the others it
// counts as much as a typical category does, in either kind of class, until the teacher
// says otherwise.
//
// Over every category the class has, not only the ones this child has work in, so the
// figure is one a teacher can be shown in Setup and is the same for every child.
//
// Only the categories that count. One set aside from the grade has no share of it, so its
// weight, if it was ever given one, says nothing about what a typical category is worth.
export function unweightedShare(
  categories: readonly Pick<Category, 'weight' | 'countsTowardGrade'>[],
): number {
  const set = categories.flatMap((c) =>
    c.weight === undefined || !categoryCounts(c) ? [] : [c.weight],
  )
  return set.length === 0 ? 1 : set.reduce((sum, w) => sum + w, 0) / set.length
}

// Per-category totals with drop-lowest applied. Extra credit is folded into the
// category's earned points (so in weighted mode it lifts that category) and is never
// part of the denominator.
function gradeCategories(gb: Gradebook, items: Item[], sectionId: SectionId): CategoryGrade[] {
  const share = unweightedShare(
    Object.values(gb.categories).filter((c) => c.sectionId === sectionId),
  )
  const groups = new Map<CategoryId, Item[]>()
  for (const item of items) {
    const list = groups.get(item.assignment.categoryId) ?? []
    list.push(item)
    groups.set(item.assignment.categoryId, list)
  }

  const out: CategoryGrade[] = []
  for (const [categoryId, list] of groups) {
    const category = gb.categories[categoryId]
    const dropN = category?.dropLowestN ?? 0
    const regular = list.filter((i) => !i.normalized.extraCredit)
    const extra = list.filter((i) => i.normalized.extraCredit)
    // Lowest by percent. Missing zeros are droppable.
    const kept = [...regular]
      .sort((a, b) => a.normalized.percent - b.normalized.percent)
      .slice(Math.min(dropN, Math.max(regular.length - 1, 0)))
    const dropped = regular.length - kept.length
    const earnedRegular = kept.reduce((s, i) => s + i.normalized.earned, 0)
    const earnedExtra = extra.reduce((s, i) => s + i.normalized.earned, 0)
    const possible = kept.reduce((s, i) => s + i.normalized.possible, 0)
    // The work behind the number, so a card can be opened on a category the way it can be
    // opened on a standard. Which pieces were dropped is carried per item rather than left
    // to the count: a teacher looking at why a category reads 78% wants to see the two
    // that were left out, not be told that two were.
    const droppedIds = new Set(regular.filter((i) => !kept.includes(i)).map((i) => i.assignment.id))
    const contributing: CategoryContribution[] = list.map((i) => ({
      assignmentId: i.assignment.id,
      title: i.assignment.title,
      dueDate: i.assignment.dueDate,
      percent: i.normalized.percent,
      dropped: droppedIds.has(i.assignment.id),
    }))
    out.push({
      categoryId,
      name: category?.name ?? grading.uncategorized,
      earned: earnedRegular + earnedExtra,
      possible,
      percent: possible > 0 ? (earnedRegular + earnedExtra) / possible : 0,
      weight: category?.weight ?? share,
      dropped,
      contributing,
    })
  }
  return out.sort(
    (a, b) =>
      (gb.categories[a.categoryId]?.sortOrder ?? 0) - (gb.categories[b.categoryId]?.sortOrder ?? 0),
  )
}
