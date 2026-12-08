import { useState } from 'react'

import type { CalendarDate } from '@/domain/dates'

import type { Run } from './month-dates'

// Dragging across a month to pick up a run of dates.
//
// The gesture that makes winter break one movement rather than fourteen. Both months have
// it -- the Schedule's, where the run is marked as days off, and Plan's, where the same
// run is marked from the same toolbar button -- so it lives here rather than in either of
// them, and the two cannot drift apart over what a drag across the same fortnight means.
//
// The run while the pointer is still down is kept here; the settled run belongs to the tab,
// which is where the button that acts on it lives.
//
// Split that way rather than lifted whole. Every cell the pointer crosses sets the live
// one, and with that state in the tab it was a render of the entire tab per cell -- the
// week's geometry, the roster options, all thirty cells and every hover in them, thirty
// times for a fortnight's holiday, to move a ring by one square. The tab only ever needed
// the answer.
export function useDateRun(
  picked: Run | undefined,
  onPicked: (run: Run | undefined) => void,
): {
  // Whether a date is inside the run on show: the live one while a drag is under way, and
  // the settled one otherwise.
  readonly holds: (on: CalendarDate) => boolean
  // Belongs on the grid rather than on a cell, so that a release anywhere settles the run.
  // Released outside the grid, a handler on a cell never fired and the drag stayed live:
  // re-entering a cell later went on extending the selection with no button held down.
  readonly release: () => void
  // Spread onto a cell.
  readonly cell: (on: CalendarDate) => {
    readonly onPointerDown: () => void
    readonly onPointerEnter: (e: React.PointerEvent) => void
  }
} {
  const [drag, setDrag] = useState<Run | undefined>(undefined)
  const shown = drag ?? picked

  return {
    holds: (on) => shown !== undefined && on >= shown.from && on <= shown.to,
    release: () => {
      if (drag === undefined) return
      onPicked(drag)
      setDrag(undefined)
    },
    cell: (on) => ({
      onPointerDown: () => {
        setDrag({ from: on, to: on })
      },
      // Whether a drag is in progress is read off the event rather than kept in state:
      // `buttons` says whether one is held down now, which is the one bit a flag of our
      // own could get out of step with.
      onPointerEnter: (e) => {
        if (e.buttons !== 1 || drag === undefined) return
        setDrag(on < drag.from ? { from: on, to: drag.to } : { ...drag, to: on })
      },
    }),
  }
}
