import type { ScheduledDay } from '@/domain/compute'

import { type DayWindow, gridShape, windowFor } from './calendar-geometry'
import { useFittedScale } from './use-fitted-scale'

// The grid a view draws: which hours, at what scale, and which of them a block may occupy.
//
// One hook for the day and the week, because the order of the three steps is subtle and both
// were doing them by hand. The scale is fitted to the hours the class would have had, not to
// the hours the teacher chose -- fitting the chosen ones made the control a magnifier, since
// taking two empty hours off the bottom gave back the same grid with every block taller.
// Fitted to the default and then cropped, an hour is the same height whatever the hours are.
//
// Three hand-rolled copies of an ordering is how the day and the week came to draw another
// class's blocks two different ways; see gridShape for the steps themselves.
export function useGridShape(
  pane: React.RefObject<HTMLElement | null>,
  days: readonly ScheduledDay[],
  // The hours the teacher asked for, in minutes, where they asked. Either end, or neither.
  hours: { from?: number | undefined; to?: number | undefined } | undefined,
  fit: { min: number; max: number },
): DayWindow {
  const base = windowFor(days, fit.min)
  const { px, paneHeight } = useFittedScale(pane, base, fit)
  return gridShape({ ...base, px }, hours, paneHeight)
}
