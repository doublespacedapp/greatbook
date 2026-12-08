import { scores } from '@/copy'
import {
  type LateDeduction,
  formatPercent,
  levelText,
  matchLevel,
  scoredFraction,
} from '@/domain/compute'
import type { Assignment, Rounding, Scale, ScaleLevel, Score, ScoreType } from '@/domain/schema'

// What a docked score earned and what came off, ready to render.
//
// Formatted here rather than in the components so the two numbers are put through exactly
// the same formatter as the number in the cell, in the same units. A breakdown whose
// "18" was rounded differently from the cell's "16" would read as a third number.
export type LateBreakdown = { original: string; penalty: string }

// The earned value is read back off the deduction rather than taken from the score, so the
// two numbers cannot be sourced separately and disagree. lateDeduction guarantees that
// what it reports as taken off, added back to what remains, is what the work earned --
// including when the deduction floored at zero.
export function lateBreakdown(assignment: Assignment, deduction: LateDeduction): LateBreakdown {
  return {
    original: formatValue(deduction.adjusted + deduction.penalty, assignment),
    penalty: formatValue(deduction.penalty, assignment),
  }
}

// The short text a grid cell shows for a score.
//
// A docked score shows what it now counts for, because that is the number the grade beside
// it was worked out from. What the work earned is one hover away, and is still what the
// editor opens with -- see editableScoreText.
export function formatScoreValue(
  score: Score,
  assignment: Assignment,
  deduction?: LateDeduction,
): string {
  switch (score.status.kind) {
    case 'missing':
      return scores.codes.missing
    case 'excused':
      return scores.codes.excused
    case 'scored':
      return formatValue(deduction?.adjusted ?? score.status.value, assignment, score.status.outOf)
    default: {
      const never: never = score.status
      throw new Error(`Unhandled status ${String(never)}`)
    }
  }
}

// One number in the units its assignment is marked in. Shared by the cell, the breakdown
// and the worked example in Setup, so all three say a quantity the same way.
//
// outOf is the paper's own total where that is not the column's. A points cell shows the
// whole fraction then, because the difference is the thing worth seeing: two bare numbers
// in one column, one out of five and one out of ten, are not comparable and nothing on the
// screen would say so. A percent cell does not, because the figure it shows is already
// comparable and is what the column is for; its marks are one hover away.
function formatValue(value: number, assignment: Assignment, outOf?: number): string {
  const type = assignment.scoreType
  switch (type.kind) {
    case 'points':
      return outOf === undefined
        ? trimNumber(value)
        : scores.hover.fraction(trimNumber(value), trimNumber(outOf))
    case 'percent':
      return `${trimNumber(value * 100)}%`
    case 'masteryLevel':
      // The number is the score; the label rides along in the hover text.
      return String(value + 1)
    case 'completeIncomplete':
      return value >= 1 ? scores.codes.done : scores.codes.notDone
    default: {
      const never: never = type
      throw new Error(`Unhandled score type ${String(never)}`)
    }
  }
}

// What a cell's hover says about the score, a line at a time: the score spelled out, then
// any comment.
//
// The score here is what the work earned, not what it now counts for -- the cell already
// shows that, and this is where the number behind it lives.
//
// Lines rather than one string. It used to be joined with middots, because a browser
// tooltip cannot break a line; the card can, so where a line ends is a decision again.
//
// What a hover says about one score, in the parts a panel draws rather than as a sentence.
//
// `figures` is the row of numbers: the marks as a fraction and what they come to as a
// percent, or the one form a score type has instead -- a level's name, Done, Missing. The
// first figure leads and the rest are quieter, because the fraction is what the teacher
// marked and the percent is what the grade is worked out from.
//
// `late` is the one row that takes the caution orange: what came off when the class docks
// late work, and the bare word when it does not, because then nothing else says the paper
// was late.
//
// The score here is what the work earned, not what it now counts for -- the cell already
// shows that, and this is where the number behind it lives.
export type ScoreHover = {
  figures: readonly string[]
  late: string | undefined
  note: string | undefined
}

export function scoreHover(
  score: Score | undefined,
  assignment: Assignment,
  scales: Record<string, Scale>,
  rounding: Rounding,
  deduction?: LateDeduction,
): ScoreHover {
  const figures: string[] = []
  if (score !== undefined) {
    const type = assignment.scoreType
    if (score.status.kind === 'missing') figures.push(scores.hover.missing)
    else if (score.status.kind === 'excused') figures.push(scores.hover.excused)
    else {
      const value = score.status.value
      // What this paper was out of, which is the column's total unless the teacher wrote
      // another one on it.
      const outOf = score.status.outOf
      switch (type.kind) {
        case 'points': {
          const total = outOf ?? type.total
          figures.push(scores.hover.fraction(trimNumber(value), trimNumber(total)))
          figures.push(formatPercent(value / total, rounding))
          break
        }
        case 'percent':
          // The cell shows the percent already, so repeating it would be the whole hover
          // saying nothing. The marks behind it are another matter: 3/4 and 5/6 sit in one
          // column as 75% and 83.3%, and which paper was which is exactly what a teacher
          // checking their marking came here for.
          if (outOf !== undefined)
            figures.push(scores.hover.fraction(trimNumber(value * outOf), trimNumber(outOf)))
          figures.push(formatPercent(value, rounding))
          break
        case 'masteryLevel': {
          const scale = scales[type.scaleId]
          const level = scale?.levels[value]
          figures.push(
            scale === undefined || level === undefined
              ? scores.hover.level(value + 1)
              : levelText(scale, level),
          )
          break
        }
        case 'completeIncomplete':
          figures.push(value >= 1 ? scores.codes.done : scores.codes.notDone)
          break
        default: {
          const never: never = type
          throw new Error(`Unhandled score type ${String(never)}`)
        }
      }
    }
  }
  return {
    figures,
    late:
      deduction !== undefined
        ? scores.penalty.amount(formatValue(deduction.penalty, assignment))
        : score?.late === true
          ? scores.hover.late
          : undefined,
    note: score?.comment,
  }
}

// Whether there is anything at all to say about a score.
export function hasScoreHover(hover: ScoreHover): boolean {
  return hover.figures.length > 0 || hover.late !== undefined || hover.note !== undefined
}

// What the editor should start with when a cell is opened without typing.
export function editableScoreText(score: Score | undefined, assignment: Assignment): string {
  if (score === undefined) return ''
  if (score.status.kind === 'missing') return scores.entered.missing
  if (score.status.kind === 'excused') return scores.entered.excused
  const value = score.status.value
  // Marks the teacher wrote come back as they wrote them, in either column: retyping what
  // the box already says has to change nothing, and a cell that opened on "75" after 3/4
  // was entered would lose the 3 and the 4 the moment it was confirmed.
  const outOf = score.status.outOf
  switch (assignment.scoreType.kind) {
    case 'points':
      return outOf === undefined
        ? trimNumber(value)
        : scores.hover.fraction(trimNumber(value), trimNumber(outOf))
    case 'percent':
      return outOf === undefined
        ? trimNumber(value * 100)
        : scores.hover.fraction(trimNumber(value * outOf), trimNumber(outOf))
    case 'masteryLevel':
      return String(value + 1)
    case 'completeIncomplete':
      return value >= 1 ? scores.entered.complete : scores.entered.incomplete
    default: {
      const never: never = assignment.scoreType
      throw new Error(`Unhandled score type ${String(never)}`)
    }
  }
}

export function pointsLabel(assignment: Assignment, scales: Record<string, Scale>): string {
  return scoringLabel(assignment.scoreType, scales)
}

// What an assignment is marked out of, in the words the column header uses.
//
// Takes the scoring rather than the assignment, so the panel can name a way of scoring the
// teacher has only just picked off the tabs and not yet saved -- which is the whole of what
// the question about converting marks is asking them to compare.
export function scoringLabel(type: ScoreType, scales: Record<string, Scale>): string {
  switch (type.kind) {
    case 'points':
      return scores.units.points(trimNumber(type.total))
    case 'percent':
      return scores.units.percent
    case 'masteryLevel':
      return scales[type.scaleId]?.name.toLowerCase() ?? scores.units.levels
    case 'completeIncomplete':
      return scores.units.completeIncomplete
    default: {
      const never: never = type
      throw new Error(`Unhandled score type ${String(never)}`)
    }
  }
}

export function trimNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100)
}

// The level a score sits on, for coloring one cell.
//
// A score already recorded as a level is that level, on the scale it was scored
// against. Turning it into a percent and matching it back against the scale's own
// minimums does not round-trip: on the default four levels, a 2 becomes 33% and
// matches Beginning, so the cell took the wrong color out of the legend.
//
// Points, percents, and done/not done have no level of their own, so they are matched
// against the class's level scale the same way a course grade or a standard rollup is.
export function levelAt(
  value: number,
  assignment: Assignment,
  scales: Record<string, Scale>,
  masteryScale: Scale | undefined,
  rounding: Rounding,
  outOf?: number,
): { scale: Scale; level: ScaleLevel } | undefined {
  const type = assignment.scoreType
  if (type.kind === 'masteryLevel') {
    const scale = scales[type.scaleId]
    const level = scale?.levels[value]
    return scale === undefined || level === undefined ? undefined : { scale, level }
  }
  if (masteryScale === undefined) return undefined
  // Against the total this paper was marked out of: four out of five is shaded as four
  // fifths, not as four tenths, which is the band the cell beside it is in.
  const level = matchLevel(masteryScale, scoredFraction(value, type, scales, outOf), rounding)
  return level === undefined ? undefined : { scale: masteryScale, level }
}

// The translucent fill a level paints, in a cell or in the legend's swatch.
export function levelFill(level: ScaleLevel): string | undefined {
  return level.color === undefined
    ? undefined
    : `color-mix(in srgb, ${level.color} 30%, transparent)`
}
