import { describe, expect, it } from 'vitest'

import { timeOfDay } from '@/domain/dates'
import type { PlannedBlock } from '@/store'
import { nowAndNext } from '@/ui/calendar/plan/plan-now'

// The block a teacher is in and the one after it, at a stated time of day.
//
// Tested as a function rather than through the strip, so the clock is an argument rather
// than something to be faked: a test that pretends about the time and drives a pointer at
// the same time is two kinds of pretending, and the second one is what breaks.

// Only the two fields the answer turns on. The rest of a resolved block is beside the point
// here, and inventing it would suggest these assertions depended on it.
const at = (start: string, end: string): PlannedBlock =>
  ({
    block: { start: timeOfDay(start), end: timeOfDay(end) },
    lesson: undefined,
  }) as unknown as PlannedBlock

// In the order the day runs in, which is the order plannable hands them over in.
const day = [at('09:00', '09:45'), at('10:00', '10:45'), at('11:00', '11:45')]

describe('the block a time falls in', () => {
  it('is the one under way, with the one after it', () => {
    const { current, next } = nowAndNext(day, timeOfDay('10:20'))
    expect(current?.block.start).toBe('10:00')
    expect(next?.block.start).toBe('11:00')
  })

  it('is nothing between two blocks, which still name what is next', () => {
    const { current, next } = nowAndNext(day, timeOfDay('09:50'))
    expect(current).toBeUndefined()
    expect(next?.block.start).toBe('10:00')
  })

  it('is nothing before the day, where every block is still to come', () => {
    const { current, next } = nowAndNext(day, timeOfDay('08:00'))
    expect(current).toBeUndefined()
    expect(next?.block.start).toBe('09:00')
  })

  it('is nothing after the last one, and there is nothing next', () => {
    const { current, next } = nowAndNext(day, timeOfDay('15:00'))
    expect(current).toBeUndefined()
    expect(next).toBeUndefined()
  })

  it('ends a block at its end rather than carrying it a minute further', () => {
    // The minute a block ends belongs to whatever comes next, not to it.
    expect(nowAndNext(day, timeOfDay('09:45')).current).toBeUndefined()
    expect(nowAndNext(day, timeOfDay('09:44')).current?.block.start).toBe('09:00')
  })
})
