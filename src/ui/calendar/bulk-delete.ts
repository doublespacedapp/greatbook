import type { CalendarDate } from '@/domain/dates'
import type { TimeBlockId } from '@/domain/ids'
import type { Gradebook } from '@/domain/schema'
import type { actions } from '@/store'

import type { Occurrence } from './use-block-selection'

// Taking a selection off the week: which calls to make, in what order, and how many times.
//
// A pure list of steps rather than a loop inside the button, because the rules below are
// the kind that look obvious and are not, and a rule that is only expressed as a loop in a
// click handler is a rule with no test over it. What a wrong one costs is a term of lessons
// in the wrong week.

// The four answers, which are the delete popover's own rather than the save popover's.
// `allOfIt` removes the row outright; the other three are dropOccurrence's.
export type DropHow = 'skipIt' | 'moveTheRest' | 'endItHere' | 'allOfIt'

export type DropStep =
  | {
      readonly kind: 'occurrence'
      readonly blockId: TimeBlockId
      readonly date: CalendarDate
      readonly how: actions.OneOccurrence
    }
  | { readonly kind: 'whole'; readonly blockId: TimeBlockId }

// Whether the four answers are worth asking for at all.
//
// They are a question about which turns of a repeating block are meant, so a selection of
// one-offs has nothing to answer: every reading of it removes the same rows. Asked anyway,
// it would be four doors into one room.
export function anyRepeats(gb: Gradebook, chosen: readonly Occurrence[]): boolean {
  return chosen.some((at) => gb.timeBlocks[at.blockId]?.when.repeats.kind !== 'once')
}

export function planDrop(chosen: readonly Occurrence[], how: DropHow): DropStep[] {
  // Grouped by row, because three of the four answers are about the row rather than about
  // the date, and a selection can hold two dates of one row: a teacher who swept Tuesday
  // and Thursday of the same Speech block has picked one row twice.
  const byBlock = new Map<TimeBlockId, CalendarDate[]>()
  for (const at of chosen) {
    const dates = byBlock.get(at.blockId) ?? []
    if (!dates.includes(at.date)) dates.push(at.date)
    byBlock.set(at.blockId, dates)
  }

  const steps: DropStep[] = []
  for (const [blockId, dates] of byBlock) {
    // Removing the row is one call however many of its days were picked. Twice would be a
    // second delete of something already gone -- harmless, and still a lie about what the
    // teacher asked for.
    if (how === 'allOfIt') {
      steps.push({ kind: 'whole', blockId })
      continue
    }
    const inOrder = [...dates].sort()
    if (how === 'skipIt') {
      // Every date, because skipping is about the dates and each one is its own answer.
      for (const date of inOrder) steps.push({ kind: 'occurrence', blockId, date, how })
      continue
    }
    // And the earliest date only, for the two that cut the row short.
    //
    // Both stop the block the day before the date they are given, so the later dates in the
    // selection are already gone once the earliest has been handled -- and the second call
    // would be made against a row that no longer reaches that far, or, for moveTheRest,
    // against an id that has just been split away from the days it named.
    const first = inOrder[0]
    if (first !== undefined) steps.push({ kind: 'occurrence', blockId, date: first, how })
  }
  return steps
}
