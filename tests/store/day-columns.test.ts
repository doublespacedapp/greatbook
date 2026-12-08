import { describe, expect, it } from 'vitest'

import { calendarDate } from '@/domain/dates'
import { dayColumns } from '@/store/selectors/day-columns'

const d = calendarDate

describe('dayColumns', () => {
  it('has no columns when there is nothing to bound', () => {
    expect(dayColumns({}, [], [])).toEqual([])
  })

  it('gives every weekday of a range, in order', () => {
    // Mon 5 Oct 2026 to Fri 9 Oct 2026.
    expect(dayColumns({ start: d('2026-10-05'), end: d('2026-10-09') }, [], [])).toEqual([
      '2026-10-05',
      '2026-10-06',
      '2026-10-07',
      '2026-10-08',
      '2026-10-09',
    ])
  })

  // A Saturday detention or a Sunday phone call is something the teacher entered, so it
  // gets a column even though no weekday sweep would produce one.
  it('adds a weekend day something was recorded on', () => {
    const columns = dayColumns(
      { start: d('2026-10-05'), end: d('2026-10-12') },
      [d('2026-10-10')],
      [d('2026-10-10')],
    )
    expect(columns).toContain('2026-10-10')
  })

  // The two lists are not the same list. A grading period that ends on a Saturday -- and
  // October 2026 does -- would otherwise put a weekend column on the end of the term,
  // because it was fed in beside the days something was recorded on.
  it('does not give a bounding date a column of its own', () => {
    const saturday = d('2026-10-31')
    const columns = dayColumns({}, [d('2026-10-01'), saturday], [])
    expect(columns).not.toContain('2026-10-31')
    expect(columns).toHaveLength(22)
  })

  it('leaves out a recorded day outside the range', () => {
    const columns = dayColumns(
      { start: d('2026-10-05'), end: d('2026-10-09') },
      [d('2026-11-10')],
      [d('2026-11-10')],
    )
    expect(columns).not.toContain('2026-11-10')
  })

  it('fills an open end from the days there are records on', () => {
    const columns = dayColumns({ end: d('2026-10-07') }, [d('2026-10-05')], [d('2026-10-05')])
    expect(columns[0]).toBe('2026-10-05')
    expect(columns[columns.length - 1]).toBe('2026-10-07')
  })

  // The freeze this guards against: a date input reports a complete value on every
  // keystroke, so typing 2026 into the year arrives as 0002 first. weekdaysBetween walks a
  // day at a time, and year 2 to 2026 is around 740,000 of them.
  //
  // The date filter refuses those years before they reach here; this is the second line.
  it('caps an absurd span rather than walking two thousand years of it', () => {
    const columns = dayColumns({ start: d('0002-01-01'), end: d('2026-10-09') }, [], [])
    expect(columns.length).toBeLessThan(600)
    // Still ends where it was asked to, so what is shown is the recent end of the span.
    expect(columns[columns.length - 1]).toBe('2026-10-09')
  })
})
