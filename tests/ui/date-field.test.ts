import { describe, expect, it } from 'vitest'

import { compose, readWholeDate, splitDate } from '@/ui/components/date-field'
import { calendarDate } from '@/domain/dates'

const thisYear = String(new Date().getFullYear())

describe('the boxes as a stored date', () => {
  it('makes a date only when all three boxes hold one', () => {
    expect(compose({ month: '09', day: '14', year: '2026' })).toBe('2026-09-14')
    expect(compose({ month: '', day: '14', year: '2026' })).toBeUndefined()
    expect(compose({ month: '09', day: '', year: '2026' })).toBeUndefined()
    expect(compose({ month: '09', day: '14', year: '' })).toBeUndefined()
  })

  // The half-typed year is the whole reason the field exists. A native date input reports
  // 0002, then 0020, then 0202 on the way to 2026, and every one of those is a date it
  // will hand over; here they are three boxes that do not yet make one.
  it('holds a year back until all four digits are there', () => {
    expect(compose({ month: '09', day: '14', year: '2' })).toBeUndefined()
    expect(compose({ month: '09', day: '14', year: '20' })).toBeUndefined()
    expect(compose({ month: '09', day: '14', year: '202' })).toBeUndefined()
    expect(compose({ month: '09', day: '14', year: '2026' })).toBe('2026-09-14')
  })

  // Total, so the caller's undefined means "no date" and never "something was typed that
  // we quietly threw away".
  it('refuses a day the month does not have', () => {
    expect(compose({ month: '02', day: '31', year: '2026' })).toBeUndefined()
    expect(compose({ month: '04', day: '31', year: '2026' })).toBeUndefined()
    expect(compose({ month: '13', day: '01', year: '2026' })).toBeUndefined()
    expect(compose({ month: '00', day: '01', year: '2026' })).toBeUndefined()
    expect(compose({ month: '01', day: '00', year: '2026' })).toBeUndefined()
  })

  it('knows which Februaries have a twenty-ninth', () => {
    expect(compose({ month: '02', day: '29', year: '2024' })).toBe('2024-02-29')
    expect(compose({ month: '02', day: '29', year: '2026' })).toBeUndefined()
    // 1900 is the exception the simple rule gets wrong: divisible by four, and not a leap
    // year, because it is a century that is not divisible by four hundred.
    expect(compose({ month: '02', day: '29', year: '1900' })).toBeUndefined()
    expect(compose({ month: '02', day: '29', year: '2000' })).toBe('2000-02-29')
  })

  it('takes a stored date apart and puts it back together unchanged', () => {
    const date = calendarDate('2026-09-14')
    expect(splitDate(date)).toEqual({ month: '09', day: '14', year: '2026' })
    expect(compose(splitDate(date))).toBe(date)
    expect(splitDate(undefined)).toEqual({ month: '', day: '', year: '' })
  })
})

describe('a whole date typed into one box', () => {
  it('splits the ways a teacher writes one', () => {
    expect(readWholeDate('9/14/2026', '')).toEqual({ month: '09', day: '14', year: '2026' })
    expect(readWholeDate('09-14-2026', '')).toEqual({ month: '09', day: '14', year: '2026' })
    expect(readWholeDate('2026-09-14', '')).toEqual({ month: '09', day: '14', year: '2026' })
  })

  it('reads a month written as a word, either side of the day', () => {
    expect(readWholeDate('sep 14 2026', '')).toEqual({ month: '09', day: '14', year: '2026' })
    expect(readWholeDate('September 14, 2026', '')).toEqual({
      month: '09',
      day: '14',
      year: '2026',
    })
    expect(readWholeDate('14 September 2026', '')).toEqual({ month: '09', day: '14', year: '2026' })
  })

  // A gradebook holds this school year and the one either side of it, so a teacher writing
  // 26 means 2026. Nothing in it wants 1926.
  it('reads a two-digit year as this century', () => {
    expect(readWholeDate('9/14/26', '')?.year).toBe('2026')
  })

  // A teacher writing 9/14 in September means this September, and if the field already
  // holds a year they mean that one -- a due date typed into a term that spans a new year.
  it('takes the year from the field when none is typed', () => {
    expect(readWholeDate('9/14', '2027')).toEqual({ month: '09', day: '14', year: '2027' })
    expect(readWholeDate('9/14', '')?.year).toBe(thisYear)
    expect(readWholeDate('sep 14', '')?.year).toBe(thisYear)
  })

  // Undefined is the ordinary case, not an error: it means the teacher is part-way through
  // the box, and the caller treats what was typed as just that box.
  it('says nothing for a box still being typed into', () => {
    expect(readWholeDate('9', '')).toBeUndefined()
    expect(readWholeDate('', '')).toBeUndefined()
    expect(readWholeDate('   ', '')).toBeUndefined()
  })

  it('says nothing for a date that could not have happened', () => {
    expect(readWholeDate('2/31/2026', '')).toBeUndefined()
    expect(readWholeDate('13/01/2026', '')).toBeUndefined()
    expect(readWholeDate('smarch 14 2026', '')).toBeUndefined()
  })
})
