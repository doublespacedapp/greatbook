import { titleOf } from '@/domain/compute'
import type { CalendarDate } from '@/domain/dates'
import type { TimeBlockId } from '@/domain/ids'
import type { Gradebook } from '@/domain/schema'
import { standardShort } from '@/domain/standard-text'
import type { PlannedDay } from '@/store'

// What every span of Plan needs and none of them owns.
//
// A plain module rather than one of the three view files, for the reason month-dates.ts is
// one: a file that exports a component and a plain function beside it is a file the dev
// server cannot hot-reload. It is also the only place the tab and two of the views can all
// import from without one view reaching into another.

// One meeting, named by the block and the date rather than by a row, because a meeting with
// nothing written in it has no row yet and is still openable.
export type Chosen = { blockId: TimeBlockId; date: CalendarDate } | undefined

// Moving a plan by dragging it onto the meeting it is moving to.
//
// Held by the tab rather than by a card, because a drag starts on one card and ends on
// another: neither of them knows about the other, and the tab is the thing that does.
export type Dragging = {
  readonly from: Chosen
  readonly over: Chosen
  readonly onStart: (blockId: TimeBlockId, date: CalendarDate) => void
  readonly onOver: (blockId: TimeBlockId, date: CalendarDate) => void
  readonly onDrop: (blockId: TimeBlockId, date: CalendarDate) => void
}

export const sameMeeting = (a: Chosen, b: Chosen) =>
  b !== undefined && a?.blockId === b.blockId && a.date === b.date

// What one card needs said about it, worked out once per day rather than once per card.
export function cardsFor(gb: Gradebook, day: PlannedDay) {
  return day.blocks.map((planned) => ({
    planned,
    title: titleOf(gb, planned.block.topic),
    codes: (planned.lesson?.standardIds ?? [])
      .map((id) => gb.standards[id])
      .filter((standard) => standard !== undefined)
      // The code, or the name of a standard that has none.
      .map(standardShort),
    set: (planned.lesson?.assignmentIds ?? [])
      .map((id) => gb.assignments[id]?.title)
      .filter((title): title is string => title !== undefined),
  }))
}
