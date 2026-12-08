import { describe, expect, it } from 'vitest'

import {
  CalendarDate,
  Instant,
  calendarDate,
  compareCalendarDates,
  isWithin,
  todayLocal,
} from '@/domain/dates'
import { schoolYearLabel, schoolYearStartFor } from '@/domain/defaults'

describe('dates', () => {
  it('accepts calendar dates and rejects datetimes in their place', () => {
    expect(CalendarDate.safeParse('2026-09-08').success).toBe(true)
    expect(CalendarDate.safeParse('2026-09-08T00:00:00Z').success).toBe(false)
    expect(CalendarDate.safeParse('2026-13-01').success).toBe(false)
  })

  it('accepts instants and rejects bare dates in their place', () => {
    expect(Instant.safeParse('2026-09-08T12:00:00.000Z').success).toBe(true)
    expect(Instant.safeParse('2026-09-08').success).toBe(false)
  })

  it('orders and bounds calendar dates as strings', () => {
    const a = calendarDate('2026-09-08')
    const b = calendarDate('2026-10-30')
    expect(compareCalendarDates(a, b)).toBe(-1)
    expect(isWithin(calendarDate('2026-10-01'), a, b)).toBe(true)
    expect(isWithin(calendarDate('2026-11-01'), a, b)).toBe(false)
  })

  it('derives the school year from a date', () => {
    expect(schoolYearStartFor(calendarDate('2026-09-06'))).toBe(2026)
    expect(schoolYearStartFor(calendarDate('2027-03-01'))).toBe(2026)
    expect(schoolYearLabel(2026)).toBe('2026-27')
  })

  it('formats today from an injected clock', () => {
    expect(todayLocal(() => new Date(2026, 8, 6, 15, 0, 0))).toBe('2026-09-06')
  })
})
