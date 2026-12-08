import { describe, expect, it } from 'vitest'

import { type NormalizeContext, lateDeduction, normalizeScore } from '@/domain/compute'
import { calendarDate, instant } from '@/domain/dates'
import { defaultGradingPolicy, defaultMasteryScale } from '@/domain/defaults'
import { newId, scoreKey } from '@/domain/ids'
import type { Assignment, GradingPolicy, Score, ScoreStatus, ScoreType } from '@/domain/schema'

const mastery = defaultMasteryScale(newId.section('sec'), newId.scale('m'))
const policy: GradingPolicy = defaultGradingPolicy(newId.scale('l'), mastery.id)
const at = instant('2026-10-01T00:00:00.000Z')

function assignment(scoreType: ScoreType, extra: Partial<Assignment> = {}): Assignment {
  return {
    id: newId.assignment('a'),
    sectionId: newId.section('s'),
    subjectId: newId.subject('math'),
    title: 'Quiz',
    dueDate: calendarDate('2026-09-15'),
    scoreType,
    categoryId: newId.category('quiz'),
    standardIds: [],
    countsTowardGrade: true,
    extraCredit: false,
    sortOrder: 0,
    createdAt: at,
    ...extra,
  }
}

function score(status: ScoreStatus): Score {
  const studentId = newId.student('stu')
  const assignmentId = newId.assignment('a')
  return {
    key: scoreKey(studentId, assignmentId),
    studentId,
    assignmentId,
    status,
    late: false,
    updatedAt: at,
  }
}

function ctx(overrides: Partial<NormalizeContext> = {}): NormalizeContext {
  return { policy, scales: { [mastery.id]: mastery }, categories: {}, ...overrides }
}

describe('normalizeScore', () => {
  it('turns points into a fraction with earned and possible', () => {
    const n = normalizeScore(
      score({ kind: 'scored', value: 8 }),
      assignment({ kind: 'points', total: 10 }),
      ctx(),
    )
    expect(n).toEqual({
      kind: 'percent',
      percent: 0.8,
      earned: 8,
      possible: 10,
      missing: false,
      extraCredit: false,
    })
  })

  it('reads percent, level, and complete scores through their score type', () => {
    expect(
      normalizeScore(
        score({ kind: 'scored', value: 0.75 }),
        assignment({ kind: 'percent' }),
        ctx(),
      ),
    ).toMatchObject({ percent: 0.75, possible: 1 })
    // A level stands for the middle of its own band, not an evenly spaced slot. Level
    // index 2 is Proficient, which the default scale puts at 75% up to 90%.
    expect(
      normalizeScore(
        score({ kind: 'scored', value: 2 }),
        assignment({ kind: 'masteryLevel', scaleId: mastery.id }),
        ctx(),
      ),
    ).toMatchObject({ percent: 0.825 })
    // The top level runs to full marks, so Advanced from 90% stands at 95%.
    expect(
      normalizeScore(
        score({ kind: 'scored', value: 3 }),
        assignment({ kind: 'masteryLevel', scaleId: mastery.id }),
        ctx(),
      ),
    ).toMatchObject({ percent: 0.95 })
    expect(
      normalizeScore(
        score({ kind: 'scored', value: 1 }),
        assignment({ kind: 'completeIncomplete' }),
        ctx(),
      ),
    ).toMatchObject({ percent: 1 })
    expect(
      normalizeScore(
        score({ kind: 'scored', value: 0 }),
        assignment({ kind: 'completeIncomplete' }),
        ctx(),
      ),
    ).toMatchObject({ percent: 0 })
  })

  it('excludes excused, ungraded, and not-counted work', () => {
    const a = assignment({ kind: 'points', total: 10 })
    expect(normalizeScore(score({ kind: 'excused' }), a, ctx())).toEqual({
      kind: 'excluded',
      reason: 'excused',
    })
    expect(normalizeScore(undefined, a, ctx())).toEqual({ kind: 'excluded', reason: 'notGraded' })
    expect(
      normalizeScore(
        score({ kind: 'scored', value: 9 }),
        assignment({ kind: 'points', total: 10 }, { countsTowardGrade: false }),
        ctx(),
      ),
    ).toEqual({ kind: 'excluded', reason: 'notCounted' })
  })

  it('excludes work due before the student joined', () => {
    const a = assignment({ kind: 'points', total: 10 })
    expect(
      normalizeScore(
        score({ kind: 'scored', value: 9 }),
        a,
        ctx({ enrollmentStart: calendarDate('2026-09-20') }),
      ),
    ).toEqual({ kind: 'excluded', reason: 'beforeEnrollment' })
    expect(
      normalizeScore(
        score({ kind: 'scored', value: 9 }),
        a,
        ctx({ enrollmentStart: calendarDate('2026-09-15') }),
      ),
    ).toMatchObject({ kind: 'percent' })
  })

  // One answer, for the course grade and for a standard level alike: the two settings
  // became one, so what a missing paper does cannot differ between them.
  it('treats missing work per policy', () => {
    const a = assignment({ kind: 'points', total: 10 })
    const missing = score({ kind: 'missing' })
    expect(normalizeScore(missing, a, ctx())).toEqual({
      kind: 'excluded',
      reason: 'missingExcluded',
    })
    expect(
      normalizeScore(
        missing,
        a,
        ctx({ policy: { ...policy, missingTreatment: { kind: 'zero' } } }),
      ),
    ).toMatchObject({ percent: 0, earned: 0, possible: 10, missing: true })
  })

  it('ignores missing extra credit entirely', () => {
    const a = assignment({ kind: 'points', total: 5 }, { extraCredit: true })
    expect(normalizeScore(score({ kind: 'missing' }), a, ctx())).toEqual({
      kind: 'excluded',
      reason: 'missingExcluded',
    })
    expect(normalizeScore(score({ kind: 'scored', value: 5 }), a, ctx())).toMatchObject({
      earned: 5,
      extraCredit: true,
    })
  })
})

describe('lateDeduction', () => {
  const late = (status: ScoreStatus): Score => ({ ...score(status), late: true })
  const points = assignment({ kind: 'points', total: 20 })

  it('docks nothing when the class docks nothing', () => {
    expect(lateDeduction(late({ kind: 'scored', value: 18 }), points, { kind: 'none' })).toBe(
      undefined,
    )
  })

  it('docks nothing from work that was not late', () => {
    expect(
      lateDeduction(score({ kind: 'scored', value: 18 }), points, { kind: 'points', amount: 5 }),
    ).toBe(undefined)
  })

  it('takes points off a points assignment', () => {
    expect(
      lateDeduction(late({ kind: 'scored', value: 18 }), points, { kind: 'points', amount: 5 }),
    ).toEqual({ penalty: 5, adjusted: 13 })
  })

  // Percent is of what the assignment is worth, so ten percent of a paper out of twenty is
  // two points, not ten. This is the case the setting is most often misread as.
  it('takes a percent of what the assignment is worth', () => {
    expect(
      lateDeduction(late({ kind: 'scored', value: 18 }), points, { kind: 'percent', amount: 10 }),
    ).toEqual({ penalty: 2, adjusted: 16 })
  })

  it('docks a percent assignment in fractions', () => {
    const percent = assignment({ kind: 'percent' })
    expect(
      lateDeduction(late({ kind: 'scored', value: 0.9 }), percent, {
        kind: 'percent',
        amount: 10,
      }),
    ).toEqual({ penalty: 0.1, adjusted: 0.8 })
  })

  // There are no points on a percent assignment to take.
  it('leaves a percent assignment alone for a points penalty', () => {
    expect(
      lateDeduction(late({ kind: 'scored', value: 0.9 }), assignment({ kind: 'percent' }), {
        kind: 'points',
        amount: 5,
      }),
    ).toBe(undefined)
  })

  it('never docks a level or a done / not done', () => {
    const level = assignment({ kind: 'masteryLevel', scaleId: mastery.id })
    const done = assignment({ kind: 'completeIncomplete' })
    for (const penalty of [
      { kind: 'points', amount: 1 },
      { kind: 'percent', amount: 50 },
    ] as const) {
      expect(lateDeduction(late({ kind: 'scored', value: 2 }), level, penalty)).toBe(undefined)
      expect(lateDeduction(late({ kind: 'scored', value: 1 }), done, penalty)).toBe(undefined)
    }
  })

  // A late paper can be worth nothing; it cannot be worth less. What comes back is what
  // actually came off, so adjusted plus penalty is still what the work earned -- which is
  // how the interface recovers the original to show beside the deduction.
  it('stops at zero and reports what actually came off', () => {
    expect(
      lateDeduction(late({ kind: 'scored', value: 3 }), points, { kind: 'points', amount: 5 }),
    ).toEqual({ penalty: 3, adjusted: 0 })
  })

  // setLate on an ungraded cell writes a row that is both missing and late. missingTreatment
  // has already answered what that counts for, and docking it again would take the penalty
  // off a zero.
  it('leaves missing and excused work alone', () => {
    expect(lateDeduction(late({ kind: 'missing' }), points, { kind: 'points', amount: 5 })).toBe(
      undefined,
    )
    expect(lateDeduction(late({ kind: 'excused' }), points, { kind: 'points', amount: 5 })).toBe(
      undefined,
    )
  })
})

describe('normalizeScore with a late penalty', () => {
  it('counts what the work is worth after the deduction', () => {
    const a = assignment({ kind: 'points', total: 20 })
    const scored = { ...score({ kind: 'scored', value: 18 }), late: true }
    const docking = ctx({ policy: { ...policy, latePenalty: { kind: 'points', amount: 5 } } })
    expect(normalizeScore(scored, a, docking)).toMatchObject({
      percent: 0.65,
      earned: 13,
      possible: 20,
    })
    // The same score, in a class that docks nothing.
    expect(normalizeScore(scored, a, ctx())).toMatchObject({ percent: 0.9, earned: 18 })
  })
})

describe('a paper marked out of a total of its own', () => {
  it('is weighed against that total rather than the whole column', () => {
    const a = assignment({ kind: 'points', total: 10 })
    // Four out of five, in a column out of ten. Four fifths, not two fifths.
    expect(normalizeScore(score({ kind: 'scored', value: 4, outOf: 5 }), a, ctx())).toMatchObject({
      percent: 0.8,
      earned: 4,
      possible: 5,
    })
    // And the ordinary cell beside it is untouched.
    expect(normalizeScore(score({ kind: 'scored', value: 4 }), a, ctx())).toMatchObject({
      percent: 0.4,
      earned: 4,
      possible: 10,
    })
  })

  it('counts for one assignment either way in a percent column', () => {
    // Three quarters and five sixths in the one column: a percent column weighs every
    // assignment the same however many marks it was out of, so the marks are remembered
    // without changing what the work is worth.
    const a = assignment({ kind: 'percent' })
    expect(
      normalizeScore(score({ kind: 'scored', value: 0.75, outOf: 4 }), a, ctx()),
    ).toMatchObject({ percent: 0.75, possible: 1 })
    expect(
      normalizeScore(score({ kind: 'scored', value: 5 / 6, outOf: 6 }), a, ctx()),
    ).toMatchObject({ possible: 1 })
  })

  it('is docked against its own total when late work loses a percentage', () => {
    // A tenth off a paper out of five is half a point. Against the column's ten it would
    // be one, which is the same tenth taken twice over.
    const a = assignment({ kind: 'points', total: 10 })
    const latePenalty: GradingPolicy['latePenalty'] = { kind: 'percent', amount: 10 }
    const scored = { ...score({ kind: 'scored', value: 4, outOf: 5 }), late: true }
    expect(lateDeduction(scored, a, latePenalty)).toEqual({ penalty: 0.5, adjusted: 3.5 })
    expect(normalizeScore(scored, a, ctx({ policy: { ...policy, latePenalty } }))).toMatchObject({
      percent: 0.7,
      possible: 5,
    })
  })

  it('fails a missing row against the whole column', () => {
    // Nothing was handed in, so there is no paper to have had a total of its own, and the
    // zero a class may give it is a zero out of everything the work was worth.
    const a = assignment({ kind: 'points', total: 10 })
    const zeroing = ctx({ policy: { ...policy, missingTreatment: { kind: 'zero' } } })
    expect(normalizeScore(score({ kind: 'missing' }), a, zeroing)).toMatchObject({
      possible: 10,
      earned: 0,
    })
  })
})
