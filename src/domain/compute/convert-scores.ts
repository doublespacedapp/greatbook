import type { Scale, ScoreStatus, ScoreType } from '../schema'

import { possiblePoints, scoredFraction } from './normalize'
import { roundHalfUp } from './rounding'

// Marks already given, reread under a different way of scoring.
//
// The number in a cell means nothing on its own: 8 is eight points out of ten, or eight
// percent, or the ninth level of a scale that has four. So changing how an assignment is
// scored has to convert what is already there, and the app used to reread it instead --
// silently turning a column of papers marked out of ten into percents in the hundreds.
//
// Everything goes through the share of the work the student earned, which is the one thing
// every way of scoring agrees on and is what the grade was worked out from all along. So a
// conversion never changes a single grade, which is the property that makes it safe to do
// to a term's marking without asking twice.

// What a mark converts to, or nothing when the new scoring has no way to hold it.
export type Converted = { value: number; outOf?: number | undefined }

// Two ways of scoring that store the same numbers, so there is nothing to convert.
export function sameScoreType(a: ScoreType, b: ScoreType): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'points' && b.kind === 'points') return a.total === b.total
  if (a.kind === 'masteryLevel' && b.kind === 'masteryLevel') return a.scaleId === b.scaleId
  return true
}

// How much of what is on the paper survives the trip.
//
// 'none' is nothing to do. 'exact' is points and percent among themselves, which carry a
// figure across and can carry it back. 'coarse' is anything through levels or done / not
// done, which are bands rather than quantities: a mark that falls in one comes back as the
// middle of that band and not as itself. The difference is what the teacher is asked
// about, so it is answered here from the two kinds alone, before anything is written.
export function conversionLoss(from: ScoreType, to: ScoreType): 'none' | 'exact' | 'coarse' {
  if (sameScoreType(from, to)) return 'none'
  // A points column marked out of a different number is not a conversion. See
  // convertScoreValue: the marks stand and the denominator under them moves.
  if (from.kind === 'points' && to.kind === 'points') return 'none'
  const quantity = (t: ScoreType) => t.kind === 'points' || t.kind === 'percent'
  return quantity(from) && quantity(to) ? 'exact' : 'coarse'
}

// The level a share of the work falls in, as the index a score stores: the highest level
// whose minimum is at or below it.
//
// The inverse of levelFraction, and exact against it, because levelFraction hands back the
// middle of a band and the middle of a band is in that band. Deliberately not matchLevel,
// which rounds to the class's display decimals first: that is right for choosing the level
// to show beside a grade and wrong here, where a class's display setting has no business
// deciding what gets written into a score.
export function fractionLevel(fraction: number, scale: Scale | undefined): number {
  const levels = scale?.levels
  if (levels === undefined || levels.length === 0) return 0
  let index = 0
  for (const [i, level] of levels.entries()) if (fraction >= level.minPercent) index = i
  return index
}

// One stored mark under new scoring, or undefined when the new scoring cannot hold it.
//
// Only done / not done returns undefined, and only from something that had a figure in it.
// What counts as done is a school's rule rather than a fact about the column -- a paper
// worth a third is a pass in one class and not in another -- so rather than invent a pass
// mark the teacher never set, the marks are handed back as unconvertible and the interface
// asks before clearing them.
export function convertScoreValue(
  status: Extract<ScoreStatus, { kind: 'scored' }>,
  from: ScoreType,
  to: ScoreType,
  scales: Record<string, Scale>,
): Converted | undefined {
  if (sameScoreType(from, to)) return { value: status.value, outOf: status.outOf }
  // A points column marked out of a different number leaves every mark exactly where it
  // is. 8 stays 8 and is now out of twenty, because a teacher who opens the panel to change
  // 10 to 20 is almost always correcting a total for marks they are about to enter, and
  // silently turning their 8s into 16s would be the surprise. It does move every grade,
  // which the panel says under the box while the number is being typed.
  if (from.kind === 'points' && to.kind === 'points')
    return { value: status.value, outOf: status.outOf }
  const fraction = scoredFraction(status.value, from, scales, status.outOf)
  switch (to.kind) {
    case 'points': {
      // The paper's own total comes along: a student who sat a version out of five is
      // still out of five when the column changes to being marked out of twenty.
      const total = status.outOf ?? possiblePoints(to)
      return { value: roundHalfUp(fraction * total, 2), outOf: status.outOf }
    }
    case 'percent':
      // The marks come along as well, so a percent column keeps saying which paper was 3
      // of 4 and which was 5 of 6, and so the trip back is exact rather than merely close.
      return { value: Math.min(1, fraction), outOf: status.outOf }
    case 'masteryLevel':
      // A level is not out of anything, so the marks stop here. Going on to another way of
      // scoring afterwards gives the middle of the band, which is what 'coarse' says.
      return { value: fractionLevel(fraction, scales[to.scaleId]) }
    case 'completeIncomplete':
      return undefined
    default: {
      const never: never = to
      throw new Error(`Unhandled score type ${String(never)}`)
    }
  }
}
