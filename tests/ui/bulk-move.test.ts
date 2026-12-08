import { describe, expect, it } from 'vitest'

import { calendarDate } from '@/domain/dates'
import { newId } from '@/domain/ids'
import { planEdit } from '@/ui/calendar/bulk-move'
import type { Occurrence } from '@/ui/calendar/use-block-selection'

// What dragging a selection to new hours turns into.
//
// The same shape planDrop has and for the same reason: a selection can hold two dates of one
// row, and two of the three answers are about the row rather than about the date. Called once
// per picked occurrence, the second call would be aimed at a row the first had already split
// away from the days it named -- and what that costs is a term of lessons at the wrong time,
// which no screen would show.

const speech = newId.timeBlock('speech')
const math = newId.timeBlock('math')
const TUE = calendarDate('2026-09-15')
const THU = calendarDate('2026-09-17')

const at = (blockId: typeof speech, date: typeof TUE): Occurrence => ({ blockId, date })

describe('planning a move over a selection', () => {
  it('moves every date that was picked, because each one becomes its own block', () => {
    // "Just this one" makes a one-off carrying the new hours and leaves the row alone
    // everywhere else, so two picked dates are two of them.
    const steps = planEdit([at(speech, TUE), at(speech, THU)], 'justThisOne')

    expect(steps).toEqual([
      { blockId: speech, date: TUE, how: 'justThisOne' },
      { blockId: speech, date: THU, how: 'justThisOne' },
    ])
  })

  it('splits a row once, at the earliest date picked', () => {
    // The row stops the day before the date it is given and a new one starts on it. Called
    // again at the later date, the second call would cut the new row short on a day it was
    // meant to be running.
    const steps = planEdit([at(speech, THU), at(speech, TUE)], 'thisAndTheRest')

    expect(steps).toEqual([{ blockId: speech, date: TUE, how: 'thisAndTheRest' }])
  })

  it('edits a row once however many of its days were picked', () => {
    const steps = planEdit([at(speech, TUE), at(speech, THU)], 'everyOne')

    expect(steps).toEqual([{ blockId: speech, date: TUE, how: 'everyOne' }])
  })

  it('keeps two different rows apart', () => {
    const steps = planEdit([at(speech, TUE), at(math, TUE)], 'thisAndTheRest')

    expect(steps).toHaveLength(2)
    expect(steps.map((s) => s.blockId).sort()).toEqual([math, speech].sort())
  })

  it('ignores the same occurrence picked twice', () => {
    expect(planEdit([at(speech, TUE), at(speech, TUE)], 'justThisOne')).toHaveLength(1)
  })

  it('splits a weekday off once, however many of its dates were picked', () => {
    // The first call takes Tuesday off the row. A second for the Tuesday after would find a
    // row that no longer meets on it and edit the whole of what is left.
    const nextTue = calendarDate('2026-09-22')
    expect(planEdit([at(speech, nextTue), at(speech, TUE)], 'thisWeekday')).toEqual([
      { blockId: speech, date: TUE, how: 'thisWeekday' },
    ])
    // Two weekdays of one row are two splits, and two rows on one weekday are one each.
    expect(planEdit([at(speech, TUE), at(speech, THU)], 'thisWeekday')).toHaveLength(2)
    expect(planEdit([at(speech, TUE), at(math, TUE)], 'thisWeekday')).toHaveLength(2)
    // From a date on is split at the earliest date picked, and once.
    expect(planEdit([at(speech, nextTue), at(speech, TUE)], 'thisWeekdayOnward')).toEqual([
      { blockId: speech, date: TUE, how: 'thisWeekdayOnward' },
    ])
  })
})
