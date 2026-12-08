import { minutesOf } from '@/domain/dates'

import { type DayWindow, topOf } from './calendar-geometry'
import { useNow } from './use-now'

// Where the clock is on a day being drawn.
//
// Red, and the one red thing on the tab, because it is the only mark that means "now"
// rather than "this is how the day is arranged". Everything else on a schedule is a plan.
//
// Shared by the day and the week. The day had one and the week had nothing, so the view a
// teacher actually keeps open -- the week -- was the one that could not say where in it
// they were. Drawn only in the column whose date is today, and only while the clock is
// inside the window the view is showing: a line pinned to an edge because now is off the
// top would be a line saying the wrong time.
export function NowLine({ window }: { window: DayWindow }) {
  // Ticking, so the line moves. Read during render and never again, it sat wherever it was
  // at whatever minute some unrelated re-render last happened -- which on the one view a
  // teacher leaves open all day is the view that was most wrong. See useNow.
  const now = minutesOf(useNow())
  if (now < window.from || now > window.to) return null
  return (
    // A two-pixel bar rather than a border on a box with no height. The dot below is placed
    // against this element, and a border draws inside the edge of a zero-height box, so the
    // line a reader sees and the line the dot was centred on were one pixel apart.
    <div
      className="bg-destructive pointer-events-none absolute inset-x-0 z-20"
      style={{ top: topOf(window, now) - LINE_H / 2, height: LINE_H }}
      aria-hidden="true"
    >
      {/* A dot at the left end, so the line reads as a hand on a clock face rather than as
          a border somebody left on a block. Centred on the line both ways, in pixels: at
          Tailwind's steps the nearest offsets put it a pixel high and mostly outside the
          column, which at this size is the difference between a dot on a line and a dot
          beside one. */}
      <span
        className="bg-destructive absolute rounded-full"
        style={{ top: LINE_H / 2 - DOT / 2, left: -DOT / 2, width: DOT, height: DOT }}
      />
    </div>
  )
}

// The line, and the dot at the end of it.
const LINE_H = 2
const DOT = 8
