import { describe, expect, it } from 'vitest'

import type { ScheduledBlock, ScheduledDay } from '@/domain/compute'
import { type CalendarDate, timeOfDay } from '@/domain/dates'
import { newId } from '@/domain/ids'
import { datesOnShow } from '@/ui/calendar/month-dates'
import { gridShape, hiddenIn, windowFor } from '@/ui/calendar/calendar-geometry'

// The chosen hours, and the one thing that says what they are hiding.
//
// The hours are obeyed exactly, so a block outside them is drawn on no span and the grid is
// the only route to a block. The count beside the Hours button is therefore the only thing
// standing between a teacher and a block they cannot reach -- which makes "which days does it
// count" a correctness question rather than a detail.

const block = (start: string, end: string): ScheduledBlock => ({
  blockId: newId.timeBlock(`${start}-${end}`),
  start: timeOfDay(start),
  end: timeOfDay(end),
  minutes: 0,
  title: 'Math',
  topic: { label: 'Math' },
  place: 'here',
  teacher: 'withThem',
  planner: 'include',
  adults: [],
  who: { kind: 'wholeClass' },
})

const day = (date: string, blocks: ScheduledBlock[]): ScheduledDay => ({
  sectionId: newId.section('s'),
  date: date as CalendarDate,
  source: { kind: 'usual', cycleName: '' },
  classBlocks: blocks,
  outBlocks: [],
  groupBlocks: [],
  ownBlocks: [],
  allInClass: [],
  elsewhere: [],
  drawsAs: undefined,
})

// 2026-09-14 is a Monday; the week is the 14th to the 18th, and the month is September.
const MONDAY = '2026-09-14' as CalendarDate
const WEEK = [
  '2026-09-14',
  '2026-09-15',
  '2026-09-16',
  '2026-09-17',
  '2026-09-18',
] as CalendarDate[]

describe('which dates a span shows', () => {
  it('is the one date on a day', () => {
    expect(datesOnShow('day', MONDAY, WEEK)).toEqual([MONDAY])
  })

  it('is the five the tab already holds on a week', () => {
    expect(datesOnShow('week', MONDAY, WEEK)).toEqual(WEEK)
  })

  it('is every school day of the month on a month', () => {
    const dates = datesOnShow('month', MONDAY, WEEK)
    // More than a week, no weekends, and the month's own days are in it.
    expect(dates.length).toBeGreaterThan(20)
    expect(dates).toContain('2026-09-01' as CalendarDate)
    expect(dates).toContain('2026-09-30' as CalendarDate)
    expect(dates.some((d) => d === ('2026-09-19' as CalendarDate))).toBe(false)
  })

  it('does not answer the week for every span', () => {
    // The fault this holds: the tab has the week's five days in hand whatever the span is, so
    // reaching for those was right in one span out of three. In the month it made the hidden
    // count read 0 while a block on another week sat outside the hours, undrawn and
    // unreachable; in the day it counted blocks that day does not have.
    expect(datesOnShow('day', MONDAY, WEEK)).not.toEqual(WEEK)
    expect(datesOnShow('month', MONDAY, WEEK)).not.toEqual(WEEK)
  })
})

describe('what the chosen hours hide', () => {
  const inside = day('2026-09-14', [block('10:00', '11:00')])
  const early = day('2026-09-15', [block('07:00', '07:45')])
  const late = day('2026-09-16', [block('16:00', '16:30')])

  const hoursOf = (
    days: readonly ScheduledDay[],
    set: { from?: number | undefined; to?: number | undefined } | undefined,
  ) => hiddenIn(days, gridShape(windowFor(days), set))

  it('counts nothing when the hours hold every block', () => {
    expect(hoursOf([inside], { from: 9 * 60, to: 12 * 60 })).toBe(0)
  })

  it('counts a block above the chosen start and below the chosen end', () => {
    expect(hoursOf([inside, early], { from: 9 * 60 })).toBe(1)
    expect(hoursOf([inside, late], { to: 15 * 60 })).toBe(1)
    expect(hoursOf([inside, early, late], { from: 9 * 60, to: 15 * 60 })).toBe(2)
  })

  it('counts nothing at an end the teacher left unset', () => {
    // An unset end takes the default, and the default widens to hold every block in view --
    // so nothing can fall outside it.
    expect(hoursOf([inside, early, late], undefined)).toBe(0)
    expect(hoursOf([inside, early], { to: 17 * 60 })).toBe(0)
  })

  it('does not count a block the hours merely cut through', () => {
    // Half on screen is on screen: it is drawn from the boundary and can be pressed. Only a
    // block with nothing to draw is hidden. See outsideWindow.
    const straddles = day('2026-09-14', [block('08:00', '10:00')])
    expect(hoursOf([straddles], { from: 9 * 60 })).toBe(0)
  })

  it('counts over exactly the days it is given', () => {
    // Which is the whole of the bug: the same block counts or does not by which days the
    // caller hands in.
    expect(hoursOf([inside], { from: 9 * 60 })).toBe(0)
    expect(hoursOf([inside, early], { from: 9 * 60 })).toBe(1)
  })
})
