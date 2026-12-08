import { describe, expect, it } from 'vitest'

import { parseRoster, parseScoreInput } from '@/domain/compute'
import { calendarDate, instant } from '@/domain/dates'
import { defaultMasteryScale } from '@/domain/defaults'
import { newId } from '@/domain/ids'
import type { Assignment, ScoreType } from '@/domain/schema'

const mastery = defaultMasteryScale(newId.section('sec'), newId.scale('m'))
const scales = { [mastery.id]: mastery }

function assignment(scoreType: ScoreType): Assignment {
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
    createdAt: instant('2026-09-01T00:00:00.000Z'),
  }
}

const points = assignment({ kind: 'points', total: 10 })

describe('parseScoreInput', () => {
  it('reads points, fractions, and percents for a points assignment', () => {
    expect(parseScoreInput('8', points, scales)._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: 8 },
    })
    expect(parseScoreInput(' 8 / 10 ', points, scales)._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: 8 },
    })
    expect(parseScoreInput('85%', points, scales)._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: 8.5 },
    })
    expect(parseScoreInput('12', points, scales)._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: 12 },
    })
  })

  // A total the column does not carry is the student who sat a shorter version, so it is
  // kept rather than argued with. The total that matches is not kept: a teacher copying
  // "8/10" off the paper means the ordinary thing and should write the ordinary score.
  it('keeps a total of its own, and only when it differs from the column', () => {
    expect(parseScoreInput('4/5', points, scales)._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: 4, outOf: 5 },
    })
    expect(parseScoreInput('8/10', points, scales)._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: 8 },
    })
  })

  it('rejects marks out of nothing and garbage', () => {
    expect(parseScoreInput('8/0', points, scales).isErr()).toBe(true)
    expect(parseScoreInput('abc', points, scales).isErr()).toBe(true)
    expect(parseScoreInput('-1', points, scales).isErr()).toBe(true)
  })

  it('reads missing, excused, and clear on any assignment', () => {
    expect(parseScoreInput('m', points, scales)._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'missing' },
    })
    expect(parseScoreInput('Missing', points, scales)._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'missing' },
    })
    expect(parseScoreInput('X', points, scales)._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'excused' },
    })
    expect(parseScoreInput('ex', points, scales)._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'excused' },
    })
    expect(parseScoreInput('   ', points, scales)._unsafeUnwrap()).toEqual({ kind: 'clear' })
  })

  it('reads level labels by prefix or number for level assignments', () => {
    const levels = assignment({ kind: 'masteryLevel', scaleId: mastery.id })
    expect(parseScoreInput('prof', levels, scales)._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: 2 },
    })
    expect(parseScoreInput('4', levels, scales)._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: 3 },
    })
    expect(parseScoreInput('5', levels, scales).isErr()).toBe(true)
    expect(parseScoreInput('zz', levels, scales)._unsafeUnwrapErr().message).toContain('Beginning')
  })

  it('reads percent and complete assignments', () => {
    expect(parseScoreInput('75', assignment({ kind: 'percent' }), scales)._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: 0.75 },
    })
    expect(parseScoreInput('120', assignment({ kind: 'percent' }), scales).isErr()).toBe(true)
    // Two papers marked out of different totals, in the one column. This is what a percent
    // column is for, and until now it was the one thing it would not take.
    const percent = assignment({ kind: 'percent' })
    expect(parseScoreInput('3/4', percent, scales)._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: 0.75, outOf: 4 },
    })
    const fiveSixths = parseScoreInput('5/6', percent, scales)._unsafeUnwrap()
    expect(fiveSixths).toMatchObject({ status: { kind: 'scored', outOf: 6 } })
    if (fiveSixths.kind === 'set' && fiveSixths.status.kind === 'scored')
      expect(fiveSixths.status.value).toBeCloseTo(5 / 6)
    // Marks over the total are the same answer as a percent over 100, so the two forms
    // cannot disagree about what the column will hold.
    expect(parseScoreInput('5/4', percent, scales).isErr()).toBe(true)
    expect(parseScoreInput('3/0', percent, scales).isErr()).toBe(true)
    expect(
      parseScoreInput('y', assignment({ kind: 'completeIncomplete' }), scales)._unsafeUnwrap(),
    ).toEqual({ kind: 'set', status: { kind: 'scored', value: 1 } })
    expect(
      parseScoreInput('n', assignment({ kind: 'completeIncomplete' }), scales)._unsafeUnwrap(),
    ).toEqual({ kind: 'set', status: { kind: 'scored', value: 0 } })
  })
})

describe('parseRoster', () => {
  it('reads first-last, last-comma-first, and tab separated names', () => {
    const names = parseRoster(
      'Avery Chen\nBrooks, Jordan\nMaya\tOkafor\n\n  Elias Ray Romero  \n',
    )._unsafeUnwrap()
    expect(names).toEqual([
      { firstName: 'Avery', lastName: 'Chen' },
      { firstName: 'Jordan', lastName: 'Brooks' },
      { firstName: 'Maya', lastName: 'Okafor' },
      { firstName: 'Elias', middleName: 'Ray', lastName: 'Romero' },
    ])
  })

  it('skips a spreadsheet header row', () => {
    const names = parseRoster('First\tLast\nAvery\tChen')._unsafeUnwrap()
    expect(names).toEqual([{ firstName: 'Avery', lastName: 'Chen' }])
    expect(parseRoster('Last name, First name\nChen, Avery')._unsafeUnwrap()).toEqual([
      { firstName: 'Avery', lastName: 'Chen' },
    ])
  })

  it('keeps a single word as a first name and fails on empty input', () => {
    expect(parseRoster('Cher')._unsafeUnwrap()).toEqual([{ firstName: 'Cher', lastName: '' }])
    expect(parseRoster('\n  \n').isErr()).toBe(true)
  })
})
