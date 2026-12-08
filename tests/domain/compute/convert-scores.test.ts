import { describe, expect, it } from 'vitest'

import { conversionLoss, convertScoreValue, fractionLevel, sameScoreType } from '@/domain/compute'
import { defaultMasteryScale } from '@/domain/defaults'
import { newId } from '@/domain/ids'
import type { ScoreStatus, ScoreType } from '@/domain/schema'

const mastery = defaultMasteryScale(newId.section('sec'), newId.scale('m'))
const scales = { [mastery.id]: mastery }

// The four ways of scoring, as the panel's tabs offer them.
const points10: ScoreType = { kind: 'points', total: 10 }
const points20: ScoreType = { kind: 'points', total: 20 }
const percent: ScoreType = { kind: 'percent' }
const levels: ScoreType = { kind: 'masteryLevel', scaleId: mastery.id }
const done: ScoreType = { kind: 'completeIncomplete' }

function scored(value: number, outOf?: number): Extract<ScoreStatus, { kind: 'scored' }> {
  return outOf === undefined ? { kind: 'scored', value } : { kind: 'scored', value, outOf }
}

// Four fifths, written the way each kind of column writes it. The default scale bands at
// 0, 0.6, 0.75 and 0.9, so four fifths is Proficient, which is index 2.
const eightOfTen = scored(8)

describe('convertScoreValue', () => {
  it('carries a mark between points and percent without moving the grade', () => {
    expect(convertScoreValue(eightOfTen, points10, percent, scales)).toEqual({
      value: 0.8,
      outOf: undefined,
    })
    expect(convertScoreValue(scored(0.8), percent, points20, scales)).toEqual({
      value: 16,
      outOf: undefined,
    })
  })

  it('keeps a paper marked out of its own total out of that total', () => {
    // Four out of five in a column out of ten: the share is four fifths, not two fifths,
    // and changing the column to percent must not read the 4 against the 10.
    expect(convertScoreValue(scored(4, 5), points10, percent, scales)).toEqual({
      value: 0.8,
      outOf: 5,
    })
    // And the marks survive a change of column, so the cell still reads back 4/5.
    expect(convertScoreValue(scored(0.8, 5), percent, points20, scales)).toEqual({
      value: 4,
      outOf: 5,
    })
  })

  it('leaves the marks alone when only the total changes', () => {
    // The teacher is correcting the total, not restating every mark. 8 is still 8.
    expect(convertScoreValue(eightOfTen, points10, points20, scales)).toEqual({
      value: 8,
      outOf: undefined,
    })
    expect(conversionLoss(points10, points20)).toBe('none')
  })

  it('puts a mark in the band it falls in, and drops the marks behind it', () => {
    expect(convertScoreValue(eightOfTen, points10, levels, scales)).toEqual({ value: 2 })
    expect(convertScoreValue(scored(4, 5), points10, levels, scales)).toEqual({ value: 2 })
    // Coming back gives the middle of the band rather than the mark that went in, which is
    // the whole reason the teacher is asked before this happens.
    expect(convertScoreValue(scored(2), levels, percent, scales)).toEqual({
      value: 0.825,
      outOf: undefined,
    })
  })

  it('refuses to guess what counts as done', () => {
    expect(convertScoreValue(eightOfTen, points10, done, scales)).toBeUndefined()
    expect(convertScoreValue(scored(0.8), percent, done, scales)).toBeUndefined()
    // The other direction is answerable: a paper with marks on it was handed in.
    expect(convertScoreValue(scored(1), done, percent, scales)).toEqual({
      value: 1,
      outOf: undefined,
    })
    expect(convertScoreValue(scored(0), done, points10, scales)).toEqual({
      value: 0,
      outOf: undefined,
    })
  })

  it('holds a percent at full marks rather than going over', () => {
    // Extra credit lets a points mark pass its total, and a percent column cannot hold
    // one: the schema says so, and it was that rule rejecting the whole save that made the
    // Save button appear to do nothing.
    expect(convertScoreValue(scored(12), points10, percent, scales)).toEqual({
      value: 1,
      outOf: undefined,
    })
  })

  it('changes nothing when the scoring has not changed', () => {
    expect(sameScoreType(points10, { kind: 'points', total: 10 })).toBe(true)
    expect(sameScoreType(points10, points20)).toBe(false)
    expect(sameScoreType(levels, { kind: 'masteryLevel', scaleId: newId.scale('other') })).toBe(
      false,
    )
    expect(conversionLoss(percent, percent)).toBe('none')
    expect(conversionLoss(points10, percent)).toBe('exact')
    expect(conversionLoss(points10, levels)).toBe('coarse')
    expect(conversionLoss(levels, percent)).toBe('coarse')
  })
})

describe('fractionLevel', () => {
  it('is the inverse of the middle of a band', () => {
    // Every level goes out as the middle of its band and comes back as itself. This is the
    // property that keeps a trip through levels coarse rather than wrong.
    for (const [index] of mastery.levels.entries()) {
      const out = convertScoreValue(scored(index), levels, percent, scales)
      expect(out).toBeDefined()
      expect(fractionLevel(out?.value ?? -1, mastery)).toBe(index)
    }
  })

  it('answers the bottom level for a scale it cannot find', () => {
    expect(fractionLevel(0.8, undefined)).toBe(0)
  })
})
