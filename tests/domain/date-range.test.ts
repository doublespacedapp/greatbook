import { describe, expect, it } from 'vitest'

import { calendarDate, dayAfter, everyDate, inRange, rangeBounds } from '@/domain/dates'
import { matchesText } from '@/domain/search'

const d = calendarDate

describe('inRange', () => {
  it('takes every date when neither end is set', () => {
    expect(inRange(everyDate, d('2026-07-04'))).toBe(true)
    expect(inRange({}, d('2026-07-04'))).toBe(true)
  })

  it('is inclusive at both ends', () => {
    const range = { start: d('2026-10-01'), end: d('2026-10-31') }
    expect(inRange(range, d('2026-10-01'))).toBe(true)
    expect(inRange(range, d('2026-10-31'))).toBe(true)
    expect(inRange(range, d('2026-09-30'))).toBe(false)
    expect(inRange(range, d('2026-11-01'))).toBe(false)
  })

  // "Since the first of October" and "up to the end of term" are both real questions, and
  // neither should need the teacher to look up the other end.
  it('bounds only the end it has', () => {
    expect(inRange({ start: d('2026-10-01') }, d('2030-01-01'))).toBe(true)
    expect(inRange({ start: d('2026-10-01') }, d('2026-09-30'))).toBe(false)
    expect(inRange({ end: d('2026-10-01') }, d('2020-01-01'))).toBe(true)
    expect(inRange({ end: d('2026-10-01') }, d('2026-10-02'))).toBe(false)
  })
})

describe('rangeBounds', () => {
  it('keeps both ends when both are set, whatever it was given', () => {
    expect(rangeBounds({ start: d('2026-10-01'), end: d('2026-10-31') }, [])).toEqual({
      start: d('2026-10-01'),
      end: d('2026-10-31'),
    })
  })

  // The open end is what the class actually has something on, which is how a grid finds
  // columns for a record logged outside every grading period.
  it('fills an open end from the dates it was given', () => {
    const dated = [d('2026-09-01'), d('2027-03-01'), d('2026-11-15')]
    expect(rangeBounds({ start: d('2026-10-01') }, dated)).toEqual({
      start: d('2026-10-01'),
      end: d('2027-03-01'),
    })
    expect(rangeBounds({ end: d('2026-10-01') }, dated)).toEqual({
      start: d('2026-09-01'),
      end: d('2026-10-01'),
    })
    expect(rangeBounds(everyDate, dated)).toEqual({ start: d('2026-09-01'), end: d('2027-03-01') })
  })

  // Nothing to bound at all: a caller shows its empty state rather than being handed an
  // invented year.
  it('has no bounds when it is given nothing to bound', () => {
    expect(rangeBounds(everyDate, [])).toBeUndefined()
    expect(rangeBounds({ start: d('2026-10-01') }, [])).toBeUndefined()
  })
})

describe('dayAfter', () => {
  it('steps one day, across months and years', () => {
    expect(dayAfter(d('2026-10-01'))).toBe('2026-10-02')
    expect(dayAfter(d('2026-10-31'))).toBe('2026-11-01')
    expect(dayAfter(d('2026-12-31'))).toBe('2027-01-01')
  })

  // Read in UTC, for the reason weekdayOf is: a calendar date is a day rather than a
  // moment, and a local reading would step to the wrong day west of Greenwich.
  it('steps across a leap day', () => {
    expect(dayAfter(d('2028-02-28'))).toBe('2028-02-29')
    expect(dayAfter(d('2028-02-29'))).toBe('2028-03-01')
  })
})

describe('matchesText', () => {
  it('matches everything when nothing has been typed', () => {
    expect(matchesText('', ['anything'])).toBe(true)
    expect(matchesText('   ', ['anything'])).toBe(true)
  })

  // The case the helper exists for: two words, two fields, the other order.
  it('matches every word across the fields together, in any order', () => {
    expect(matchesText('call mum', ['Phone call', 'Mum'])).toBe(true)
    expect(matchesText('mum call', ['Phone call', 'Mum'])).toBe(true)
    expect(matchesText('call dad', ['Phone call', 'Mum'])).toBe(false)
  })

  it('ignores case and skips fields that are absent', () => {
    expect(matchesText('MUM', [undefined, 'mum'])).toBe(true)
    expect(matchesText('mum', [undefined])).toBe(false)
  })

  // A word must not be found across the join between two fields.
  it('does not match a word spanning two fields', () => {
    expect(matchesText('callmum', ['Phone call', 'Mum'])).toBe(false)
  })
})
