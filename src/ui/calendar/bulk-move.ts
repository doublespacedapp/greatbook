import { type CalendarDate, weekdayOf } from '@/domain/dates'
import type { TimeBlockId } from '@/domain/ids'
import type { actions } from '@/store'

import type { Occurrence } from './use-block-selection'

// Sliding a selection to new hours: which calls to make, and how many times.
//
// The same shape as planDrop and for the same reason -- a selection can hold two dates of
// one row, and two of the three answers are about the row rather than about the date, so a
// loop that called once per picked occurrence would act twice on rows it had already split.
// Pure, so the rules have a test over them without a browser.

export type MoveStep = {
  readonly blockId: TimeBlockId
  readonly date: CalendarDate
  readonly how: actions.WhichOnes
}

export function planEdit(chosen: readonly Occurrence[], how: actions.WhichOnes): MoveStep[] {
  const byBlock = new Map<TimeBlockId, CalendarDate[]>()
  for (const at of chosen) {
    const dates = byBlock.get(at.blockId) ?? []
    if (!dates.includes(at.date)) dates.push(at.date)
    byBlock.set(at.blockId, dates)
  }

  const steps: MoveStep[] = []
  for (const [blockId, dates] of byBlock) {
    const inOrder = [...dates].sort()
    // Every date is its own answer: each one becomes a one-off carrying the new hours, and
    // the row goes on unchanged everywhere else.
    if (how === 'justThisOne') {
      for (const date of inOrder) steps.push({ blockId, date, how })
      continue
    }
    // Once for each weekday picked. The first call takes that weekday off the row and onto
    // one of its own, so a second date on the same weekday would be aimed at a row that no
    // longer meets on it -- and would edit the whole of what is left instead.
    if (how === 'thisWeekday' || how === 'thisWeekdayOnward') {
      const seen = new Set<number>()
      for (const date of inOrder) {
        const weekday = weekdayOf(date)
        if (seen.has(weekday)) continue
        seen.add(weekday)
        steps.push({ blockId, date, how })
      }
      continue
    }
    // And once for the two that are about the row. `everyOne` edits it in place, so a second
    // call would write the same hours again; `thisAndTheRest` stops the row the day before
    // and starts a new one, so a second call would be aimed at an id that no longer reaches
    // the later date -- and would cut the new row short on the day it was meant to begin.
    const first = inOrder[0]
    if (first !== undefined) steps.push({ blockId, date: first, how })
  }
  return steps
}
