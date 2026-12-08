import { describe, expect, it } from 'vitest'

import { dotsFor } from '@/ui/calendar/plan/plan-month'

// The block of dots a month cell draws for one date.
//
// Worth its own test because the failure it guards against is silent: a cell clips what
// does not fit, so a block one row too tall draws fewer dots than the date has meetings and
// says nothing about the ones it dropped. A teacher counting dots would simply be counting
// the wrong number.
//
// The figures here are the ones in plan-month.tsx, repeated rather than imported, so that
// changing the room a cell gives its dots fails this test instead of quietly passing it.
const AREA = { width: 104, height: 50 }

// Every count a class could plausibly have in one day, and then some. Sixty is far past a
// real timetable; the point is that the arrangement has no ceiling to fall off.
const counts = Array.from({ length: 60 }, (_, i) => i + 1)

describe('the dots for a date', () => {
  it.each(counts)('fit the cell at %i meetings', (count) => {
    const { columns, rows, size, gap } = dotsFor(count)

    expect(columns * rows).toBeGreaterThanOrEqual(count)
    expect(columns * size + (columns - 1) * gap).toBeLessThanOrEqual(AREA.width)
    expect(rows * size + (rows - 1) * gap).toBeLessThanOrEqual(AREA.height)
  })

  it.each(counts)('draws something worth seeing at %i meetings', (count) => {
    expect(dotsFor(count).size).toBeGreaterThanOrEqual(3)
  })

  it('never shrinks as the day gets quieter', () => {
    // A date with fewer meetings must not draw smaller dots than a busier one beside it,
    // or a week of cells would read as though the quiet days were the crowded ones.
    for (const count of counts.slice(1)) {
      expect(dotsFor(count).size).toBeLessThanOrEqual(dotsFor(count - 1).size)
    }
  })

  it('gives a quiet day dots worth aiming at', () => {
    // The commonest shape by far: a handful of blocks, each a target for a pointer.
    expect(dotsFor(1).size).toBe(18)
    expect(dotsFor(8).size).toBeGreaterThanOrEqual(12)
  })
})
