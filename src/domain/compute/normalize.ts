import type { CalendarDate } from '../dates'
import type {
  Assignment,
  Category,
  GradingPolicy,
  LatePenalty,
  Scale,
  Score,
  ScoreType,
} from '../schema'

// Every score becomes either "excluded, and here is why" or a fraction 0..1 with the
// points behind it. Everything downstream (course grades, standard levels, trends)
// consumes this shape and never looks at raw score values again.

export type ExclusionReason =
  'notGraded' | 'excused' | 'notCounted' | 'beforeEnrollment' | 'missingExcluded'

export type Normalized =
  | { kind: 'excluded'; reason: ExclusionReason }
  | {
      kind: 'percent'
      percent: number
      earned: number
      possible: number
      missing: boolean
      extraCredit: boolean
    }

export type NormalizeContext = {
  policy: GradingPolicy
  // Assignments due before this date are excluded for the student.
  enrollmentStart?: CalendarDate | undefined
  scales: Record<string, Scale>
  // The gradebook's categories, by id. Asked for rather than optional, so that nothing
  // which works a grade out can forget that a category may have been set aside.
  categories: Record<string, Pick<Category, 'countsTowardGrade'>>
}

// Whether work filed under a category counts. Missing is yes: see Category in the schema.
export function categoryCounts(category: Pick<Category, 'countsTowardGrade'> | undefined): boolean {
  return category?.countsTowardGrade !== false
}

// What one piece of work was out of. `outOf` is the paper's own total, for the student who
// sat a shorter version; it is the denominator only where there is one to be, which is
// points. The other three ways of scoring are worth 1 apiece by definition -- every
// assignment counting the same is what they mean -- so a mark entered as 4/5 on one of
// them is remembered and shown without moving a grade.
export function possiblePoints(scoreType: ScoreType, outOf?: number): number {
  switch (scoreType.kind) {
    case 'points':
      return outOf ?? scoreType.total
    case 'percent':
    case 'masteryLevel':
    case 'completeIncomplete':
      return 1
    default: {
      const never: never = scoreType
      throw new Error(`Unhandled score type ${String(never)}`)
    }
  }
}

// A level index becomes the middle of the band that level covers.
//
// A level is a range, not a point: on the default four levels, Proficient means 75% up to
// but not including 90%, so the one number that best stands for it is 82.5%.
//
// The obvious alternative, spacing the levels evenly at 0, 1/3, 2/3 and 1, does not survive
// the trip back. Everything downstream that wants a level again asks matchLevel, which
// compares against these same minimums, and 1/3 is 33%, which lands on Beginning. A student
// marked Developing on everything rolled up to Beginning, a whole band below where they
// actually were, and the grid's colors disagreed with its own legend for the same reason.
// Taking the middle of the band means matchLevel always hands back the level it started
// from, so a rollup of one level is that level.
//
// It also means a level score carries what the scale says it carries and no more: top level
// on a scale whose top band starts at 90% contributes 95%, not 100%, because "Advanced" says
// the work was somewhere in that band rather than perfect.
export function levelFraction(levelIndex: number, scale: Scale | undefined): number {
  const levels = scale?.levels
  if (levels === undefined || levels.length === 0) return levelIndex > 0 ? 1 : 0
  const index = Math.min(Math.max(Math.round(levelIndex), 0), levels.length - 1)
  const low = levels[index]?.minPercent ?? 0
  // The top level runs to full marks; every other one runs to where the next begins.
  const high = levels[index + 1]?.minPercent ?? 1
  if (high <= low) return Math.min(1, Math.max(0, low))
  return Math.min(1, Math.max(0, (low + high) / 2))
}

// What a late paper is docked, in the units the score was entered in.
//
// The units matter: a points assignment is docked points and a percent assignment is
// docked a fraction, so every caller can go on working in the units it already works in
// and none of them has to know what a penalty is. `adjusted` is what the work now counts
// for and `penalty` is what came off; the interface shows both, which is the whole reason
// this returns a pair rather than just the new value.
export type LateDeduction = { penalty: number; adjusted: number }

// A level and a done/not-done are not quantities, so there is nothing to subtract from
// them. Minus five points off "Proficient" has no meaning, and docking a level would move
// a child down a band the scale says they are in -- so those two are never docked, and
// Setup says so beside the setting.
// Takes the setting rather than the whole policy: it reads nothing else, and the grid's
// memoized cells need something stable to hold.
export function lateDeduction(
  score: Score | undefined,
  assignment: Assignment,
  penalty: LatePenalty,
): LateDeduction | undefined {
  if (score?.late !== true) return undefined
  // Only work that has a mark. A paper marked missing is already answered by
  // missingTreatment, and setLate will create a missing row that is also late, which must
  // not be docked on top of the zero that policy may already be giving it.
  if (score.status.kind !== 'scored') return undefined
  const amount = penaltyAmount(assignment.scoreType, penalty, score.status.outOf)
  if (amount === undefined) return undefined
  // Never past zero: a late paper can be worth nothing, but it cannot be worth less. So
  // what comes off is capped at what was there, which is also what makes the pair exact --
  // subtracting first and recovering the difference afterwards turns a tenth into
  // 0.09999999999999998 on a percent assignment.
  //
  // Reporting what actually came off rather than the whole penalty matters on a small
  // score: a paper worth 3 with 5 points against it lost 3, and "− 5" beside a 0 would
  // invite a teacher to check arithmetic that is right. It also keeps `adjusted + penalty`
  // equal to what the work earned, which is how the interface recovers it.
  const taken = Math.min(amount, score.status.value)
  return { penalty: taken, adjusted: score.status.value - taken }
}

// The deduction in the assignment's own units, or undefined when this penalty does not
// apply to this kind of assignment.
function penaltyAmount(
  scoreType: ScoreType,
  penalty: LatePenalty,
  outOf?: number,
): number | undefined {
  if (penalty.kind === 'none') return undefined
  switch (scoreType.kind) {
    case 'points':
      // Percent is of what the assignment is worth, so ten percent off a paper out of
      // twenty is two points, not ten. Of what this paper was worth, so a student who sat
      // a version out of five is docked half a point where the column is docked one:
      // against the column's total it would be the same tenth taken twice over.
      return penalty.kind === 'points'
        ? penalty.amount
        : ((outOf ?? scoreType.total) * penalty.amount) / 100
    case 'percent':
      // A percent score is a fraction here, so the deduction has to be one too. A points
      // penalty has nothing to act on: there are no points to take.
      return penalty.kind === 'percent' ? penalty.amount / 100 : undefined
    case 'masteryLevel':
    case 'completeIncomplete':
      return undefined
    default: {
      const never: never = scoreType
      throw new Error(`Unhandled score type ${String(never)}`)
    }
  }
}

export function scoredFraction(
  value: number,
  scoreType: ScoreType,
  scales: Record<string, Scale>,
  outOf?: number,
): number {
  switch (scoreType.kind) {
    case 'points':
      return value / (outOf ?? scoreType.total)
    case 'percent':
      return value
    case 'masteryLevel':
      return levelFraction(value, scales[scoreType.scaleId])
    case 'completeIncomplete':
      return value >= 1 ? 1 : 0
    default: {
      const never: never = scoreType
      throw new Error(`Unhandled score type ${String(never)}`)
    }
  }
}

export function normalizeScore(
  score: Score | undefined,
  assignment: Assignment,
  ctx: NormalizeContext,
): Normalized {
  if (!assignment.countsTowardGrade) return { kind: 'excluded', reason: 'notCounted' }
  // The same answer for the same reason, said once for everything filed under a category
  // rather than once on each piece of work.
  if (!categoryCounts(ctx.categories[assignment.categoryId]))
    return { kind: 'excluded', reason: 'notCounted' }
  if (ctx.enrollmentStart !== undefined && assignment.dueDate < ctx.enrollmentStart) {
    return { kind: 'excluded', reason: 'beforeEnrollment' }
  }
  if (score === undefined) return { kind: 'excluded', reason: 'notGraded' }

  // The paper's own total where it has one, so a student who sat a version out of five is
  // weighed against five. A missing or excused row carries no marks and so no total of its
  // own, and falls back to the column's, which is what it should fail against.
  const outOf = score.status.kind === 'scored' ? score.status.outOf : undefined
  const possible = possiblePoints(assignment.scoreType, outOf)
  const extraCredit = assignment.extraCredit

  switch (score.status.kind) {
    case 'excused':
      return { kind: 'excluded', reason: 'excused' }
    case 'scored': {
      // What the work counts for, which is what it earned less anything docked for arriving
      // late. Everything downstream reads this shape and never sees the value that was
      // typed, so the penalty lands on course grades, standard levels and report cards
      // alike from this one line.
      const value =
        lateDeduction(score, assignment, ctx.policy.latePenalty)?.adjusted ?? score.status.value
      const percent = scoredFraction(value, assignment.scoreType, ctx.scales, outOf)
      const earned = assignment.scoreType.kind === 'points' ? value : percent
      return { kind: 'percent', percent, earned, possible, missing: false, extraCredit }
    }
    case 'missing':
      return normalizeMissing(possible, extraCredit, ctx)
    default: {
      const never: never = score.status
      throw new Error(`Unhandled score status ${String(never)}`)
    }
  }
}

function normalizeMissing(
  possible: number,
  extraCredit: boolean,
  ctx: NormalizeContext,
): Normalized {
  // Missing extra credit is simply nothing: no denominator to fail against.
  if (extraCredit) return { kind: 'excluded', reason: 'missingExcluded' }
  // The same answer for a course grade and for a standard level. See MissingTreatment for
  // why this stopped being two questions with two answers.
  const treatment = ctx.policy.missingTreatment
  switch (treatment.kind) {
    case 'zero':
      return { kind: 'percent', percent: 0, earned: 0, possible, missing: true, extraCredit }
    case 'exclude':
      return { kind: 'excluded', reason: 'missingExcluded' }
    default: {
      const never: never = treatment
      throw new Error(`Unhandled treatment ${String(never)}`)
    }
  }
}
