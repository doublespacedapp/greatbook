import { type Result, err, ok } from 'neverthrow'

import { scores } from '@/copy'

import type { Assignment, Scale, ScoreStatus } from '../schema'

// What a teacher types into a grid cell. Accepts what people actually type:
//   8        points (or a level index / 0-1 fraction, depending on the assignment)
//   8/10     points out of a total (the total is checked against the assignment)
//   80%      a percent
//   8l  8 late   a score plus the late flag
//   m        missing        x, ex     excused        (case-insensitive, or the full word)
//   prof     a level label prefix, for level-scored assignments
//   y, n     complete / incomplete
//   (blank)  clear the cell
export type ScoreInput =
  { kind: 'set'; status: ScoreStatus; late?: boolean | undefined } | { kind: 'clear' }

export class ScoreInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ScoreInputError'
  }
}

export function parseScoreInput(
  raw: string,
  assignment: Assignment,
  scales: Record<string, Scale>,
): Result<ScoreInput, ScoreInputError> {
  let text = raw.trim().toLowerCase()
  if (text === '') return ok({ kind: 'clear' })

  // A trailing "l" or "late" marks the score late as well.
  let late: boolean | undefined
  const lateSuffix = /^(.*?)\s*(?:\blate|l)$/.exec(text)
  if (lateSuffix?.[1] !== undefined && lateSuffix[1] !== '' && text !== 'l') {
    text = lateSuffix[1].trim()
    late = true
  }
  const withLate = (r: Result<ScoreInput, ScoreInputError>) =>
    late === undefined ? r : r.map((input) => (input.kind === 'set' ? { ...input, late } : input))

  if (text === 'm' || text === 'missing')
    return withLate(ok({ kind: 'set', status: { kind: 'missing' } }))
  if (text === 'x' || text === 'ex' || text === 'excused')
    return withLate(ok({ kind: 'set', status: { kind: 'excused' } }))

  const scoreType = assignment.scoreType
  switch (scoreType.kind) {
    case 'points': {
      const fraction = FRACTION.exec(text)
      if (fraction !== null) {
        const earned = Number(fraction[1])
        const total = Number(fraction[2])
        if (total <= 0) return err(new ScoreInputError(scores.input.outOfZero))
        // A total the teacher wrote on the paper rather than the one the column carries:
        // one student sat a shorter version, and the mark is theirs rather than a typo to
        // be argued with. Kept on the score, so it is weighed against five where the
        // column is weighed against ten. A total that matches the column's is the ordinary
        // case and is not kept, so nothing is written for the fraction a teacher types
        // simply because they are copying what is on the paper.
        return withLate(scored(earned, total === scoreType.total ? undefined : total))
      }
      const percent = /^(\d+(?:\.\d+)?)\s*%$/.exec(text)
      if (percent !== null)
        return withLate(scored(round2((Number(percent[1]) / 100) * scoreType.total)))
      const plain = /^\d+(?:\.\d+)?$/.exec(text)
      if (plain !== null) return withLate(scored(Number(text)))
      return err(new ScoreInputError(scores.input.points(scoreType.total)))
    }
    case 'percent': {
      // The marks that made the percent, which is what a teacher has in front of them:
      // one student answered 3 of 4 and the next 5 of 6, in the one column. Both are kept
      // as the marks as well as the figure, so the cell reads back what was written on the
      // paper -- but a percent column weighs every assignment the same however many marks
      // it was out of, so 3/4 and 5/6 are 75 and 83.3 here rather than 8 out of 10.
      const fraction = FRACTION.exec(text)
      if (fraction !== null) {
        const earned = Number(fraction[1])
        const total = Number(fraction[2])
        if (total <= 0) return err(new ScoreInputError(scores.input.outOfZero))
        if (earned > total) return err(new ScoreInputError(scores.input.percentTooHigh))
        return withLate(scored(earned / total, total))
      }
      const percent = /^(\d+(?:\.\d+)?)\s*%?$/.exec(text)
      if (percent === null) return err(new ScoreInputError(scores.input.percent))
      const n = Number(percent[1])
      if (n > 100) return err(new ScoreInputError(scores.input.percentTooHigh))
      return withLate(scored(n / 100))
    }
    case 'masteryLevel': {
      const scale = scales[scoreType.scaleId]
      if (scale === undefined) return err(new ScoreInputError(scores.input.scaleMissing))
      const index = /^\d+$/.exec(text)
      if (index !== null) {
        const i = Number(text)
        if (i >= 1 && i <= scale.levels.length) return withLate(scored(i - 1))
        return err(new ScoreInputError(scores.input.levelRange(scale.levels.length, [])))
      }
      const matches = scale.levels
        .map((level, i) => ({ level, i }))
        .filter(({ level }) => level.label?.toLowerCase().startsWith(text) === true)
      if (matches.length === 1 && matches[0] !== undefined) return withLate(scored(matches[0].i))
      if (matches.length > 1) return err(new ScoreInputError(scores.input.levelAmbiguous))
      const labels = scale.levels.map((l) => l.label).filter((l) => l !== undefined)
      return err(new ScoreInputError(scores.input.levelRange(scale.levels.length, labels)))
    }
    case 'completeIncomplete': {
      if (scores.accepts.complete.includes(text)) return withLate(scored(1))
      if (scores.accepts.incomplete.includes(text)) return withLate(scored(0))
      return err(new ScoreInputError(scores.input.completeIncomplete))
    }
    default: {
      const never: never = scoreType
      throw new Error(`Unhandled score type ${String(never)}`)
    }
  }
}

// Marks over a total, in either order of writing: "3/4", "3 / 4", "3.5/4".
const FRACTION = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/

function scored(value: number, outOf?: number): Result<ScoreInput, ScoreInputError> {
  if (!Number.isFinite(value) || value < 0) return err(new ScoreInputError(scores.input.negative))
  return ok({
    kind: 'set',
    status: outOf === undefined ? { kind: 'scored', value } : { kind: 'scored', value, outOf },
  })
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}
