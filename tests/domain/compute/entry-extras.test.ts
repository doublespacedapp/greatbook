import { describe, expect, it } from 'vitest'

import { parseRoster, parseScoreInput } from '@/domain/compute'
import { calendarDate, instant } from '@/domain/dates'
import { newId } from '@/domain/ids'
import { fullName, lastFirst } from '@/domain/names'
import type { Assignment } from '@/domain/schema'

const points: Assignment = {
  id: newId.assignment('a'),
  sectionId: newId.section('s'),
  subjectId: newId.subject('math'),
  title: 'Quiz',
  dueDate: calendarDate('2026-09-15'),
  scoreType: { kind: 'points', total: 10 },
  categoryId: newId.category('quiz'),
  standardIds: [],
  countsTowardGrade: true,
  extraCredit: false,
  sortOrder: 0,
  createdAt: instant('2026-09-01T00:00:00.000Z'),
}

describe('score entry with late', () => {
  it('reads a trailing l or late as the late flag', () => {
    expect(parseScoreInput('8l', points, {})._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: 8 },
      late: true,
    })
    expect(parseScoreInput('8 late', points, {})._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: 8 },
      late: true,
    })
    expect(parseScoreInput('1L', points, {})._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: 1 },
      late: true,
    })
    expect(parseScoreInput('m late', points, {})._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'missing' },
      late: true,
    })
  })

  it('does not treat a bare l as a score', () => {
    expect(parseScoreInput('l', points, {}).isErr()).toBe(true)
    expect(parseScoreInput('8', points, {})._unsafeUnwrap()).toEqual({
      kind: 'set',
      status: { kind: 'scored', value: 8 },
    })
  })
})

describe('roster middle names', () => {
  it('keeps words between first and last as the middle name', () => {
    const names = parseRoster(
      'Maria Elena Garcia Lopez\nLopez, Maria Elena\nFirst\tMiddle\tLast\nAnn\tJo\tLee',
    )._unsafeUnwrap()
    expect(names).toEqual([
      { firstName: 'Maria', middleName: 'Elena Garcia', lastName: 'Lopez' },
      { firstName: 'Maria', middleName: 'Elena', lastName: 'Lopez' },
      { firstName: 'Ann', middleName: 'Jo', lastName: 'Lee' },
    ])
  })

  it('shows middle names only in the full name', () => {
    const s = { firstName: 'Maria', middleName: 'Elena', lastName: 'Lopez' }
    expect(lastFirst(s)).toBe('Lopez, Maria')
    expect(fullName(s)).toBe('Maria Elena Lopez')
  })
})
